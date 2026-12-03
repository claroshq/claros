/**
 * Email content drafting: send context to LLM, validate output against schema.
 *
 * This is the third of four Brain functions:
 *   - compile() - task 11: prompt -> deterministic plan (runs once per prompt change)
 *   - decide()  - task 17: context -> action decision
 *   - draft()   - task 17: context -> email content (this file)
 *   - assess()  - task 20: (context + draft) -> pass/fail verdict
 */
import { draftOutputSchema, type DraftOutput } from "@claros/core";
import type { LlmProvider } from "./providers/types.js";
import { completeJson } from "./complete-json.js";
import { buildDraftMessages, type DraftPromptContext } from "./prompts/draft.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Default temperature for draft generation (Appendix B). */
export const DRAFT_TEMPERATURE = 0.7;

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export interface DraftSuccess {
  ok: true;
  draft: DraftOutput;
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
}

export interface DraftFailure {
  ok: false;
  error: string;
  /**
   * HTTP status from the provider when the failure came from an LLM call
   * (LlmProviderError.statusCode), null for network errors, undefined for
   * non-LLM failures (parse/validation). Lets the worker distinguish
   * permanent configuration faults (401/403/404) from transient ones.
   */
  statusCode?: number | null;
  /** How long the provider asked to wait (Retry-After), when it said. */
  retryAfterMs?: number;
}

export type DraftResult = DraftSuccess | DraftFailure;

// ---------------------------------------------------------------------------
// draft()
// ---------------------------------------------------------------------------

/**
 * Draft email content for a contact whose decision has already been made.
 *
 * Steps:
 * 1. Build the prompt messages from the context.
 * 2. Call the LLM via the provider.
 * 3. Parse the response as JSON.
 * 4. Validate against draftOutputSchema.
 * 5. Return the validated draft or a descriptive error.
 *
 * Provider errors are retried inside the provider; an answer that is not usable
 * JSON is asked for once more (completeJson).
 * It does NOT write to the database - the caller (worker) handles persistence.
 * It does NOT render markdown to HTML - the deterministic side does that later.
 */
export async function draft(
  provider: LlmProvider,
  ctx: DraftPromptContext,
): Promise<DraftResult> {
  // Build messages
  const messages = buildDraftMessages(ctx);

  const result = await completeJson(provider, {
    messages,
    schema: draftOutputSchema,
    temperature: DRAFT_TEMPERATURE,
    invalidLabel: "Draft validation failed",
    jsonSchema: {
      name: "draft",
      schema: {
        type: "object",
        properties: { subject: { type: "string" }, body_markdown: { type: "string" } },
        required: ["subject", "body_markdown"],
        additionalProperties: false,
      },
    },
  });
  if (!result.ok) return result;

  return {
    ok: true,
    draft: result.value,
    usage: result.usage,
  };
}
