/**
 * Flow compilation: send prompt to LLM, validate output against schema.
 *
 * This is the first of four Brain functions:
 *   - compile() - task 11: prompt -> deterministic plan (runs once per prompt change)
 *   - decide()  - task 17: context -> action decision (runs per contact per step)
 *   - draft()   - task 17: context -> email content (runs per contact per step)
 *   - assess()  - task 20: (context + draft) -> pass/fail verdict (value gate)
 */
import { compiledPlanSchema, type CompiledPlan } from "@claros/core";
import type { LlmProvider } from "./providers/types.js";
import { completeJson } from "./complete-json.js";
import { buildCompileMessages, type CompilePromptContext } from "./prompts/compile.js";

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export interface CompileSuccess {
  ok: true;
  plan: CompiledPlan;
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
}

export interface CompileFailure {
  ok: false;
  error: string;
}

export type CompileResult = CompileSuccess | CompileFailure;

// ---------------------------------------------------------------------------
// compile()
// ---------------------------------------------------------------------------

/**
 * Compile a natural-language flow description into a deterministic execution plan.
 *
 * Steps:
 * 1. Build the prompt messages from the context.
 * 2. Call the LLM via the provider.
 * 3. Parse the response as JSON.
 * 4. Validate against compiledPlanSchema.
 * 5. Return the validated plan or a descriptive error.
 *
 * Provider errors are retried inside the provider; an answer that is not usable
 * JSON is asked for once more (completeJson).
 * It does NOT write to the database - the caller (worker) handles persistence.
 */
export async function compile(
  provider: LlmProvider,
  ctx: CompilePromptContext,
): Promise<CompileResult> {
  // Build messages
  const messages = buildCompileMessages(ctx);

  const result = await completeJson(provider, {
    messages,
    schema: compiledPlanSchema,
    temperature: 0,
    invalidLabel: "Compiled plan validation failed",
  });
  if (!result.ok) return { ok: false, error: result.error };

  return {
    ok: true,
    plan: result.value,
    usage: result.usage,
  };
}
