ALTER TABLE `tenants` ADD `llm_paused_until` integer;--> statement-breakpoint
ALTER TABLE `tenants` ADD `llm_backoff_step` integer DEFAULT 0 NOT NULL;