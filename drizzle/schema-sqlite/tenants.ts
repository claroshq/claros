import {
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

/**
 * Tenants. User-facing name: "product". One instance serves many products.
 */
export const tenants = sqliteTable(
  "tenants",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    name: text("name").notNull(),
    slug: text("slug").unique().notNull(),
    plan: text("plan").default("free"), // free|pro|enterprise
    settings: text("settings", { mode: "json" }), // all tenant config (throttle, lifecycle, etc.)
    businessModel: text("business_model"), // preview_free|freemium|time_limited_trial
    createdAt: integer("created_at", { mode: "timestamp_ms" }).$defaultFn(() => new Date()),
    /** Set when the product is archived: reads stay allowed, dashboard writes answer 409. */
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    /** Optional public host name of the product (unique across the instance). */
    publicHost: text("public_host"),
    /** Default locale of the product (e.g. "en"), or null. */
    locale: text("locale"),
    /** Bumped on configuration changes; lets caches tell stale config apart. */
    configVersion: integer("config_version").notNull().default(0),
    /** LLM work of the product is paused until then after the provider failed transiently (429, 5xx, network); null when not paused. */
    llmPausedUntil: integer("llm_paused_until", { mode: "timestamp_ms" }),
    /** Consecutive pauses without a successful LLM call since; picks the next pause length. 0 when healthy. */
    llmBackoffStep: integer("llm_backoff_step").notNull().default(0),
  },
  (table) => [
    uniqueIndex("uq_tenants_public_host")
      .on(table.publicHost)
      .where(sql`public_host IS NOT NULL`),
  ],
);
