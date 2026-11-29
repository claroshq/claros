-- Messages the reaper failed after their content generation stalled three
-- times carried no reason and could not be retried. A failed message without
-- a subject never got a draft, so it failed in generation: mark it the way
-- the content worker marks a generation failure, which makes it retryable.
UPDATE lifecycle_messages
SET brain_reasoning = 'generation_failed: No draft was written. The error of each attempt was not recorded at the time.',
    status_reason = NULL
WHERE status = 'failed'
  AND subject IS NULL
  AND (brain_reasoning IS NULL OR brain_reasoning NOT LIKE 'generation_failed:%')
  AND (status_reason IS NULL OR status_reason = 'llm_budget');
