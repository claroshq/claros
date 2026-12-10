/**
 * Postgres implementation of the queries used by packages/worker/src/drain.ts.
 */
import { eq, and, sql } from "drizzle-orm";
import { gte } from "drizzle-orm";
import { tenants, contacts, flows, lifecycleMessages, suppressions, topics, contactTopics, events, flowMemberships } from "@claros/db/schema";
import type { PgDb } from "./db.js";
import type { OutboxEntry } from "../areas/shared-outbox.js";
import { pgWriteOutbox } from "./outbox.js";
import type { WorkerDrainQueries } from "../areas/worker-drain.js";

export function pgWorkerDrain(db: PgDb): WorkerDrainQueries {
  /** Run a CAS; with outbox entries, in a transaction that writes them when the CAS won. */
  async function withOutbox(
    events: { tenantId: string; outbox: OutboxEntry[] } | undefined,
    now: Date,
    cas: (tx: PgDb) => Promise<boolean>,
  ): Promise<boolean> {
    if (!events || events.outbox.length === 0) return cas(db);
    return db.transaction(async (tx) => {
      const won = await cas(tx as unknown as PgDb);
      if (won) await pgWriteOutbox(tx as unknown as PgDb, events.tenantId, events.outbox, now);
      return won;
    });
  }

  return {
    /**
     * Uses a CTE with FOR UPDATE SKIP LOCKED to:
     *   1. Select eligible messages without blocking on rows another worker holds
     *   2. Atomically set their status to 'sending' in the same statement
     *
     * This guarantees two concurrent drain workers get completely disjoint sets.
     * The claim (status = 'sending') happens inside the same SQL statement as
     * the lock, so no window exists between fetch and claim.
     */
    async claimDrainBatch({ now, limit: globalLimit, tenantIds }) {
      // Build tenant filter for the IN clause.
      const tenantFilter = sql.join(tenantIds.map((id) => sql`${id}`), sql`, `);

      // Two-step approach:
      //   1. CTE: select + lock + claim (atomically set to 'sending')
      //   2. Re-select the claimed rows joined with flows for ordering
      //
      // The CTE guarantees disjoint sets across concurrent workers (SKIP LOCKED).
      // The final SELECT re-orders by the spec-mandated sort (critical first, then
      // priority, then FIFO). UPDATE RETURNING does not preserve CTE order, so
      // we must re-sort.
      const rows = await db.execute<{
        id: string;
        tenant_id: string;
        contact_id: string;
        flow_id: string;
        flow_step_order: number | null;
        subject: string | null;
        body_html: string | null;
        body_text: string | null;
        retry_count: number | null;
        topic_id: string | null;
        status_reason: string | null;
        flow_class: string;
        priority: number | null;
        created_at: string | Date | null;
      }>(sql`
        WITH candidates AS (
          SELECT lm.id
          FROM lifecycle_messages lm
          JOIN flows f ON f.id = lm.flow_id
          WHERE lm.status = 'approved'
            AND lm.tenant_id IN (${tenantFilter})
            AND (lm.scheduled_send_at IS NULL OR lm.scheduled_send_at <= ${now})
          ORDER BY
            CASE WHEN f.flow_class = 'critical' THEN 0 ELSE 1 END ASC,
            f.priority DESC,
            lm.created_at ASC
          LIMIT ${globalLimit}
          FOR UPDATE OF lm SKIP LOCKED
        ),
        claimed AS (
          UPDATE lifecycle_messages
          SET status = 'sending', updated_at = ${now}
          WHERE id IN (SELECT id FROM candidates)
          RETURNING id, tenant_id, contact_id, flow_id, flow_step_order,
                    subject, body_html, body_text, retry_count, created_at, topic_id, status_reason
        )
        SELECT
          c.id, c.tenant_id, c.contact_id, c.flow_id, c.flow_step_order,
          c.subject, c.body_html, c.body_text, c.retry_count, c.topic_id, c.status_reason,
          f.flow_class, f.priority, c.created_at
        FROM claimed c
        JOIN flows f ON f.id = c.flow_id
        ORDER BY
          CASE WHEN f.flow_class = 'critical' THEN 0 ELSE 1 END ASC,
          f.priority DESC,
          c.created_at ASC
      `);

      return rows.rows.map((row) => ({
        id: row.id,
        tenantId: row.tenant_id,
        contactId: row.contact_id,
        flowId: row.flow_id,
        flowStepOrder: row.flow_step_order,
        subject: row.subject,
        bodyHtml: row.body_html,
        bodyText: row.body_text,
        retryCount: row.retry_count,
        topicId: row.topic_id ?? null,
        sendNow: row.status_reason === "send_now",
      }));
    },

    async listTenantsWithDueMessages(now) {
      // This is a cheap read-only query (no locks, no writes).
      const tenantRows = await db.execute<{ tenant_id: string }>(sql`
        SELECT DISTINCT m.tenant_id
        FROM lifecycle_messages m
        JOIN tenants t ON t.id = m.tenant_id
        WHERE m.status = 'approved'
          AND (m.scheduled_send_at IS NULL OR m.scheduled_send_at <= ${now})
          AND t.archived_at IS NULL
      `);
      return tenantRows.rows.map((r) => r.tenant_id);
    },

    async getTransportDailyLimit(tenantId) {
      const transportRows = await db.execute<{ daily_limit: number | null }>(sql`
        SELECT daily_limit
        FROM transport_configs
        WHERE tenant_id = ${tenantId} AND is_active = true
        ORDER BY created_at ASC, id ASC
        LIMIT 1
      `);
      return transportRows.rows[0]?.daily_limit ?? null;
    },

    async countSentSince(tenantId, since, transportId) {
      const transportFilter = transportId
        ? sql`AND (transport_id = ${transportId} OR transport_id IS NULL)`
        : sql``;
      const countRows = await db.execute<{ cnt: string }>(sql`
        SELECT COUNT(*)::text AS cnt
        FROM lifecycle_messages
        WHERE tenant_id = ${tenantId}
          AND status = 'sent'
          AND sent_at >= ${since}
          ${transportFilter}
      `);
      return parseInt(countRows.rows[0]?.cnt ?? "0", 10);
    },

    async releaseClaim(messageId, now) {
      const updated = await db
        .update(lifecycleMessages)
        .set({ status: "approved", updatedAt: now })
        .where(and(eq(lifecycleMessages.id, messageId), eq(lifecycleMessages.status, "sending")))
        .returning({ id: lifecycleMessages.id });
      return updated.length > 0;
    },

    async deferClaim(messageId, sendAt, now) {
      const updated = await db
        .update(lifecycleMessages)
        .set({
          status: "approved",
          scheduledSendAt: sendAt,
          updatedAt: now,
        })
        .where(and(eq(lifecycleMessages.id, messageId), eq(lifecycleMessages.status, "sending")))
        .returning({ id: lifecycleMessages.id });
      return updated.length > 0;
    },

    async markCancelled(messageId, now, reason) {
      const updated = await db
        .update(lifecycleMessages)
        .set({ status: "cancelled", statusReason: reason, updatedAt: now })
        .where(and(eq(lifecycleMessages.id, messageId), eq(lifecycleMessages.status, "sending")))
        .returning({ id: lifecycleMessages.id });
      return updated.length > 0;
    },

    async getExitCheckInput({ tenantId, messageId }) {
      const rows = await db
        .select({ enteredAt: flowMemberships.enteredAt, lifecycleState: contacts.lifecycleState })
        .from(lifecycleMessages)
        .innerJoin(flowMemberships, eq(flowMemberships.id, lifecycleMessages.membershipId))
        .innerJoin(contacts, eq(contacts.id, lifecycleMessages.contactId))
        .where(and(eq(lifecycleMessages.id, messageId), eq(lifecycleMessages.tenantId, tenantId)))
        .limit(1);
      const r = rows[0];
      return r && r.enteredAt ? { enteredAt: r.enteredAt, lifecycleState: r.lifecycleState ?? null } : null;
    },

    async hasEventSince({ contactId, eventName, since }) {
      const found = await db
        .select({ id: events.id })
        .from(events)
        .where(and(eq(events.contactId, contactId), eq(events.eventName, eventName), gte(events.timestamp, since)))
        .limit(1);
      return found.length > 0;
    },

    async markSuppressed(messageId, now, reason) {
      const updated = await db
        .update(lifecycleMessages)
        .set({ status: "suppressed", updatedAt: now, ...(reason ? { statusReason: reason } : {}) })
        .where(and(eq(lifecycleMessages.id, messageId), eq(lifecycleMessages.status, "sending")))
        .returning({ id: lifecycleMessages.id });
      return updated.length > 0;
    },

    async setRecipientAddress(messageId, email, now, transportId) {
      const updated = await db
        .update(lifecycleMessages)
        .set({ recipientAddress: email, updatedAt: now, ...(transportId ? { transportId } : {}) })
        .where(and(eq(lifecycleMessages.id, messageId), eq(lifecycleMessages.status, "sending")))
        .returning({ id: lifecycleMessages.id });
      return updated.length > 0;
    },

    async markSent(messageId, providerMessageId, now, transportId, events) {
      return withOutbox(events, now, async (tx) => (await tx
        .update(lifecycleMessages)
        .set({
          status: "sent",
          sentAt: now,
          providerMessageId,
          updatedAt: now,
          ...(transportId ? { transportId } : {}),
        })
        .where(and(eq(lifecycleMessages.id, messageId), eq(lifecycleMessages.status, "sending")))
        .returning({ id: lifecycleMessages.id })).length > 0);
    },

    async markFailed(messageId, now, reason, events) {
      return withOutbox(events, now, async (tx) => (await tx
        .update(lifecycleMessages)
        .set({ status: "failed", updatedAt: now, ...(reason ? { statusReason: reason } : {}) })
        .where(and(eq(lifecycleMessages.id, messageId), eq(lifecycleMessages.status, "sending")))
        .returning({ id: lifecycleMessages.id })).length > 0);
    },

    async getContact(contactId) {
      const contactRow = await db
        .select({
          email: contacts.email,
          properties: contacts.properties,
        })
        .from(contacts)
        .where(eq(contacts.id, contactId))
        .limit(1);
      return contactRow[0] ?? null;
    },

    async isSuppressed(tenantId, email) {
      // Case-insensitive via functional index on lower(email).
      // The index uq_suppressions_tenant_email_lower is keyed on lower(email), so
      // the query must use lower() on both sides to hit the index.
      const suppressionRow = await db
        .select({ id: suppressions.id })
        .from(suppressions)
        .where(
          and(
            eq(suppressions.tenantId, tenantId),
            sql`lower(${suppressions.email}) = lower(${email})`,
          ),
        )
        .limit(1);
      return suppressionRow.length > 0;
    },

    async getFlowLabel(flowId) {
      const rows = await db.select({ slug: flows.slug, name: flows.name }).from(flows).where(eq(flows.id, flowId)).limit(1);
      return rows[0] ?? null;
    },

    async getMessageActionType({ tenantId, messageId }) {
      const rows = await db
        .select({ actionType: lifecycleMessages.brainActionType })
        .from(lifecycleMessages)
        .where(and(eq(lifecycleMessages.tenantId, tenantId), eq(lifecycleMessages.id, messageId)))
        .limit(1);
      return rows[0]?.actionType ?? null;
    },

    async getFlowThrottleInfo(flowId) {
      const flowRow = await db
        .select({
          flowClass: flows.flowClass,
          compiledPlan: flows.compiledPlan,
          emailTemplate: flows.emailTemplate,
        })
        .from(flows)
        .where(eq(flows.id, flowId))
        .limit(1);
      return flowRow[0] ?? null;
    },

    async getTenantSettings(tenantId) {
      const tenantRow = await db
        .select({ settings: tenants.settings })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      return tenantRow.length > 0 ? tenantRow[0]!.settings : null;
    },

    async getRecentSends(contactId, since24h, since7d) {
      const recentSendsResult = await db.execute<{
        count_24h: string;
        count_7d: string;
        last_sent: string | Date | null;
      }>(sql`
        SELECT
          COUNT(*) FILTER (WHERE sent_at >= ${since24h})::text AS count_24h,
          COUNT(*)::text AS count_7d,
          MAX(sent_at) AS last_sent
        FROM lifecycle_messages
        WHERE contact_id = ${contactId}
          AND status IN ('sending', 'sent')
          AND sent_at >= ${since7d}
      `);

      const rawLastSent = recentSendsResult.rows[0]?.last_sent ?? null;
      return {
        countLast24h: parseInt(recentSendsResult.rows[0]?.count_24h ?? "0", 10),
        countLast7d: parseInt(recentSendsResult.rows[0]?.count_7d ?? "0", 10),
        lastSentAt: rawLastSent !== null
          ? (rawLastSent instanceof Date ? rawLastSent : new Date(rawLastSent))
          : null,
      };
    },

    async getSender(tenantId) {
      // Look up the active transport config for from address.
      const configRow = await db.execute<{
        from_email: string;
        from_name: string | null;
      }>(sql`
        SELECT from_email, from_name
        FROM transport_configs
        WHERE tenant_id = ${tenantId}
          AND is_active = true
        ORDER BY created_at ASC, id ASC
        LIMIT 1
      `);
      if (configRow.rows.length === 0) return null;
      return {
        fromEmail: configRow.rows[0]!.from_email,
        fromName: configRow.rows[0]!.from_name,
      };
    },

    async getTopicGate({ tenantId, contactId, topicId }) {
      const rows = await db
        .select({
          kind: topics.kind,
          defaultSubscribed: topics.defaultSubscribed,
          status: contactTopics.status,
        })
        .from(topics)
        .leftJoin(
          contactTopics,
          and(eq(contactTopics.topicId, topics.id), eq(contactTopics.contactId, contactId)),
        )
        .where(and(eq(topics.id, topicId), eq(topics.tenantId, tenantId)))
        .limit(1);
      const row = rows[0];
      return row ? { kind: row.kind, defaultSubscribed: row.defaultSubscribed, status: row.status ?? null } : null;
    },

    async getTenant(tenantId) {
      const tenantRow = await db
        .select({ name: tenants.name, settings: tenants.settings, publicHost: tenants.publicHost, locale: tenants.locale })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      return tenantRow[0] ?? null;
    },
  };
}
