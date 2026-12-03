/**
 * Event storage and the webhook claim on D1 when the connection drops, before
 * or after the write was applied.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { testBackends, type Backend } from "./support/backends.js";

const NOW = new Date("2026-11-20T10:00:00Z");

for (const factory of testBackends().filter((f) => f.name === "d1")) {
  describe("D1 connection failures", () => {
    let b: Backend;
    beforeAll(async () => {
      b = await factory.open();
    }, 60_000);
    afterAll(async () => {
      await b.close();
    });

    /** Fail one write batch (`match` finds it by its order) before or after it is applied. */
    async function withLostBatch<T>(when: "before" | "after", failAt: number, run: () => Promise<T>): Promise<T> {
      const client = b.db.$client;
      const real = client.batch.bind(client);
      let n = 0;
      client.batch = async (statements: unknown[]) => {
        const fail = n++ === failAt;
        if (fail && when === "before") throw new Error("D1_ERROR: Network connection lost.");
        const out = await real(statements);
        if (fail) throw new Error("D1_ERROR: Network connection lost.");
        return out;
      };
      try {
        return await run();
      } finally {
        client.batch = real;
      }
    }

    for (const when of ["before", "after"] as const) {
      for (const messageId of ["m-1", undefined]) {
        // Batch 0 is the read, batch 1 the write.
        for (const failAt of [0, 1]) {
          it(`lost ${when} batch ${failAt} applied, messageId ${messageId}: stored once, not a duplicate`, async () => {
            const tenantId = await b.newTenant();
            const result = await withLostBatch(when, failAt, () =>
              b.store.apiIngest.recordTrackEvent({
                tenantId, userId: "u", eventName: "e", properties: null, context: null, messageId, timestamp: NOW, now: NOW,
              }),
            );
            const { contacts, events } = b.schema as any;
            const [contact] = await b.db.select().from(contacts).where(eq(contacts.tenantId, tenantId));
            expect(result).toEqual({ deduplicated: false, contactId: contact.id });
            expect(contact.eventCountBucketCurrent).toBe(1);
            expect(await b.db.select().from(events).where(and(eq(events.tenantId, tenantId), eq(events.eventName, "e")))).toHaveLength(1);
          });
        }
      }
    }
  });
}
