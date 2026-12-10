/**
 * SQLite / Cloudflare D1 implementation of the queries in ../areas/worker-drain.ts.
 *
 * claimDrainBatch: Postgres uses FOR UPDATE SKIP LOCKED. Here the claim is one
 * UPDATE ... WHERE id IN (SELECT ... ORDER BY ... LIMIT ?) AND status = 'approved'
 * RETURNING statement; a single SQLite statement is atomic and D1 serialises
 * writes, so each row goes to exactly one concurrent caller. The ordering matches
 * Postgres including NULL placement (pg: DESC puts NULLs first, ASC puts them last).
 * RETURNING carries flow_class / priority via scalar subqueries so the result can
 * be re-sorted in code (RETURNING order is unspecified, as in Postgres).
 *
 * isSuppressed: SQLite lower() folds ASCII only; Postgres lower() is Unicode aware.
 * Addresses are compared the same way for ASCII, which covers practically every
 * email address.
 */
import { and, asc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import {
  contacts,
  flows,
  lifecycleMessages,
  suppressions,
  tenants,
  transportConfigs,
  topics,
  contactTopics,
  events,
  flowMemberships,
} from "@claros/db/schema-sqlite";
import type { D1Db } from "./db.js";
import type { OutboxEntry } from "../areas/shared-outbox.js";
import { d1OutboxEndpoints, d1OutboxInserts } from "./outbox.js";
import type { WorkerDrainQueries } from "../areas/worker-drain.js";

interface ClaimRow {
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
  created_at: number | null;
  flow_class: string | null;
  priority: number | null;
}

/** critical first, priority DESC (NULLs first, as pg), created_at ASC (NULLs last, as pg). */
function compareClaims(a: ClaimRow, b: ClaimRow): number {
  const ca = a.flow_class === "critical" ? 0 : 1;
  const cb = b.flow_class === "critical" ? 0 : 1;
  if (ca !== cb) return ca - cb;
  const pa = a.priority === null ? Number.POSITIVE_INFINITY : a.priority;
  const pb = b.priority === null ? Number.POSITIVE_INFINITY : b.priority;
  if (pa !== pb) return pb - pa;
  const ta = a.created_at === null ? Number.POSITIVE_INFINITY : a.created_at;
  const tb = b.created_at === null ? Number.POSITIVE_INFINITY : b.created_at;
  return ta === tb ? 0 : ta < tb ? -1 : 1;
}

export function d1WorkerDrain(db: D1Db): WorkerDrainQueries {
  /** CAS on lifecycle_messages: set `values` where id = messageId and status = 'sending'. */
  async function casFromSending(
    messageId: string,
    values: Partial<typeof lifecycleMessages.$inferInsert>,
    events?: { tenantId: string; outbox: OutboxEntry[] },
    now?: Date,
  ): Promise<boolean> {
    const update = db
      .update(lifecycleMessages)
      .set(values)
      .where(and(eq(lifecycleMessages.id, messageId), eq(lifecycleMessages.status, "sending")))
      .returning({ id: lifecycleMessages.id });
    if (!events || events.outbox.length === 0) return (await update).length > 0;
    const endpoints = await d1OutboxEndpoints(db, events.tenantId, events.outbox);
    const inserts = d1OutboxInserts(db, events.tenantId, endpoints, events.outbox, now ?? new Date(), { afterChange: true });
    const [updated] = (await db.batch([update, ...inserts] as never)) as unknown[][];
    return (updated ?? []).length > 0;
  }

  return {
    async claimDrainBatch({ now, limit, tenantIds }) {
      if (tenantIds.length === 0) return [];
      const nowMs = now.getTime();
      const rows = await db.all<ClaimRow>(sql`
        UPDATE lifecycle_messages
        SET status = 'sending', updated_at = ${nowMs}
        WHERE id IN (
            SELECT lm.id
            FROM lifecycle_messages lm
            JOIN flows f ON f.id = lm.flow_id
            WHERE lm.status = 'approved'
              AND lm.tenant_id IN (SELECT value FROM json_each(${JSON.stringify(tenantIds)}))
              AND (lm.scheduled_send_at IS NULL OR lm.scheduled_send_at <= ${nowMs})
            ORDER BY
              CASE WHEN f.flow_class = 'critical' THEN 0 ELSE 1 END ASC,
              f.priority IS NULL DESC,
              f.priority DESC,
              lm.created_at IS NULL ASC,
              lm.created_at ASC
            LIMIT ${limit}
          )
          AND status = 'approved'
        RETURNING id, tenant_id, contact_id, flow_id, flow_step_order,
                  subject, body_html, body_text, retry_count, created_at, topic_id, status_reason,
                  (SELECT f2.flow_class FROM flows f2 WHERE f2.id = flow_id) AS flow_class,
                  (SELECT f2.priority FROM flows f2 WHERE f2.id = flow_id) AS priority
      `);
      rows.sort(compareClaims);
      return rows.map((row) => ({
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
      const rows = await db.all<{ tenant_id: string }>(sql`
        SELECT DISTINCT m.tenant_id
        FROM lifecycle_messages m
        JOIN tenants t ON t.id = m.tenant_id
        WHERE m.status = 'approved'
          AND (m.scheduled_send_at IS NULL OR m.scheduled_send_at <= ${now.getTime()})
          AND t.archived_at IS NULL
      `);
      return rows.map((r) => r.tenant_id);
    },

    async getTransportDailyLimit(tenantId) {
      const rows = await db
        .select({ dailyLimit: transportConfigs.dailyLimit })
        .from(transportConfigs)
        .where(and(eq(transportConfigs.tenantId, tenantId), eq(transportConfigs.isActive, true)))
        .orderBy(asc(transportConfigs.createdAt), asc(transportConfigs.id))
        .limit(1);
      return rows[0]?.dailyLimit ?? null;
    },

    async countSentSince(tenantId, since, transportId) {
      const rows = await db
        .select({ cnt: sql<number>`count(*)` })
        .from(lifecycleMessages)
        .where(
          and(
            eq(lifecycleMessages.tenantId, tenantId),
            eq(lifecycleMessages.status, "sent"),
            gte(lifecycleMessages.sentAt, since),
            transportId
              ? or(eq(lifecycleMessages.transportId, transportId), isNull(lifecycleMessages.transportId))
              : undefined,
          ),
        );
      return Number(rows[0]?.cnt ?? 0);
    },

    releaseClaim(messageId, now) {
      return casFromSending(messageId, { status: "approved", updatedAt: now });
    },

    deferClaim(messageId, sendAt, now) {
      return casFromSending(messageId, { status: "approved", scheduledSendAt: sendAt, updatedAt: now });
    },

    markCancelled(messageId, now, reason) {
      return casFromSending(messageId, { status: "cancelled", statusReason: reason, updatedAt: now });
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

    markSuppressed(messageId, now, reason) {
      return casFromSending(messageId, { status: "suppressed", updatedAt: now, ...(reason ? { statusReason: reason } : {}) });
    },

    setRecipientAddress(messageId, email, now, transportId) {
      return casFromSending(messageId, { recipientAddress: email, updatedAt: now, ...(transportId ? { transportId } : {}) });
    },

    markSent(messageId, providerMessageId, now, transportId, events) {
      return casFromSending(messageId, {
        status: "sent",
        sentAt: now,
        providerMessageId,
        updatedAt: now,
        ...(transportId ? { transportId } : {}),
      }, events, now);
    },

    markFailed(messageId, now, reason, events) {
      return casFromSending(messageId, { status: "failed", updatedAt: now, ...(reason ? { statusReason: reason } : {}) }, events, now);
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

    async getContact(contactId) {
      const rows = await db
        .select({ email: contacts.email, properties: contacts.properties })
        .from(contacts)
        .where(eq(contacts.id, contactId))
        .limit(1);
      return rows[0] ?? null;
    },

    async isSuppressed(tenantId, email) {
      const rows = await db
        .select({ id: suppressions.id })
        .from(suppressions)
        .where(and(eq(suppressions.tenantId, tenantId), sql`lower(${suppressions.email}) = lower(${email})`))
        .limit(1);
      return rows.length > 0;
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
      const rows = await db
        .select({ flowClass: flows.flowClass, compiledPlan: flows.compiledPlan, emailTemplate: flows.emailTemplate })
        .from(flows)
        .where(eq(flows.id, flowId))
        .limit(1);
      return rows[0] ?? null;
    },

    async getTenantSettings(tenantId) {
      const rows = await db.select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      return rows.length > 0 ? rows[0]!.settings : null;
    },

    async getRecentSends(contactId, since24h, since7d) {
      const rows = await db
        .select({
          count24h: sql<number>`sum(case when ${lifecycleMessages.sentAt} >= ${since24h.getTime()} then 1 else 0 end)`,
          count7d: sql<number>`count(*)`,
          lastSent: sql<number | null>`max(${lifecycleMessages.sentAt})`,
        })
        .from(lifecycleMessages)
        .where(
          and(
            eq(lifecycleMessages.contactId, contactId),
            inArray(lifecycleMessages.status, ["sending", "sent"]),
            gte(lifecycleMessages.sentAt, since7d),
          ),
        );
      const row = rows[0];
      const lastSent = row?.lastSent ?? null;
      return {
        countLast24h: Number(row?.count24h ?? 0),
        countLast7d: Number(row?.count7d ?? 0),
        lastSentAt: lastSent === null ? null : new Date(Number(lastSent)),
      };
    },

    async getSender(tenantId) {
      const rows = await db
        .select({ fromEmail: transportConfigs.fromEmail, fromName: transportConfigs.fromName })
        .from(transportConfigs)
        .where(and(eq(transportConfigs.tenantId, tenantId), eq(transportConfigs.isActive, true)))
        .orderBy(asc(transportConfigs.createdAt), asc(transportConfigs.id))
        .limit(1);
      return rows[0] ?? null;
    },

    async getTenant(tenantId) {
      const rows = await db
        .select({ name: tenants.name, settings: tenants.settings, publicHost: tenants.publicHost, locale: tenants.locale })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      return rows[0] ?? null;
    },
  };
}
