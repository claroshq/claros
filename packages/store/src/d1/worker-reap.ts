/**
 * SQLite / Cloudflare D1 implementation of the queries in ../areas/worker-reap.ts.
 *
 * Each UPDATE is an atomic CAS (WHERE status = <expected> AND updated_at < <threshold>);
 * if another actor already advanced the row, the update hits 0 rows.
 */
import { and, eq, gte, inArray, lt, sql, type SQL } from "drizzle-orm";
import { lifecycleMessages } from "@claros/db/schema-sqlite";
import type { D1Db } from "./db.js";
import { d1OutboxEndpoints, d1OutboxInserts } from "./outbox.js";
import { LAST_ERROR_PREFIX } from "../areas/worker-reap.js";
import type { WorkerReapQueries, WorkerReapStuckInput, WorkerReapStuckStatus } from "../areas/worker-reap.js";

/** Optional tenant scope; the list is bound as one JSON array to stay under D1's parameter limit. */
function tenantFilterFor(tenantIds?: string[]): SQL | undefined {
  return tenantIds && tenantIds.length > 0
    ? sql`${lifecycleMessages.tenantId} IN (SELECT value FROM json_each(${JSON.stringify(tenantIds)}))`
    : undefined;
}

function stuck({ stuckStatus, threshold, tenantIds }: WorkerReapStuckInput): SQL[] {
  const conds: SQL[] = [eq(lifecycleMessages.status, stuckStatus), lt(lifecycleMessages.updatedAt, threshold)];
  const tenantFilter = tenantFilterFor(tenantIds);
  if (tenantFilter) conds.push(tenantFilter);
  return conds;
}

/** Columns recording why a stuck message failed (see WorkerReapQueries.failStuckMessages). */
function failReason(stuckStatus: WorkerReapStuckStatus): { statusReason: string; brainReasoning?: string } {
  if (stuckStatus === "sending") {
    return {
      statusReason: sql`COALESCE(status_reason, 'send_stuck: the transport never confirmed the send after ' || (retry_count + 1) || ' attempts')` as unknown as string,
    };
  }
  return {
    brainReasoning: sql`'generation_failed: No draft after ' || (retry_count + 1) || ' attempts. ' ||
      CASE WHEN status_reason LIKE ${LAST_ERROR_PREFIX + "%"}
        THEN 'Last error: ' || substr(status_reason, ${LAST_ERROR_PREFIX.length + 1})
        ELSE 'No error was recorded: the worker stopped during the attempt.'
      END` as unknown as string,
    statusReason: null as unknown as string,
  };
}

export function d1WorkerReap(db: D1Db): WorkerReapQueries {
  return {
    async retryStuckMessages(input) {
      return db
        .update(lifecycleMessages)
        .set({
          status: input.retryStatus,
          retryCount: sql`${lifecycleMessages.retryCount} + 1`,
          updatedAt: input.now,
        })
        .where(and(...stuck(input), lt(lifecycleMessages.retryCount, input.maxRetryCount)))
        .returning({ id: lifecycleMessages.id, tenant_id: lifecycleMessages.tenantId });
    },

    async failStuckMessages(input) {
      const rows = await db
        .update(lifecycleMessages)
        .set({ status: "failed", updatedAt: input.now, ...failReason(input.stuckStatus) })
        .where(and(...stuck(input), gte(lifecycleMessages.retryCount, input.maxRetryCount)))
        .returning({ id: lifecycleMessages.id, tenant_id: lifecycleMessages.tenantId });
      // P5b: message.failed per failed message. D1 has no interactive
      // transaction, so the outbox rows are written right after the update
      // (one batch per product); a crash in between loses the event, never
      // the state change.
      const byTenant = new Map<string, string[]>();
      for (const r of rows) byTenant.set(r.tenant_id, [...(byTenant.get(r.tenant_id) ?? []), r.id]);
      for (const [tenantId, ids] of byTenant) {
        const entries = ids.map((id) => ({ event: "message.failed", payload: { message_id: id, reason: `reap_${input.stuckStatus}` } }));
        const endpoints = await d1OutboxEndpoints(db, tenantId, entries);
        const inserts = d1OutboxInserts(db, tenantId, endpoints, entries, input.now);
        if (inserts.length > 0) await db.batch(inserts as never);
      }
      return rows;
    },
  };
}
