ALTER TABLE "tenants" ADD COLUMN "llm_paused_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "llm_backoff_step" integer DEFAULT 0 NOT NULL;