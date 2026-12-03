/**
 * One LLM call that must answer with a JSON object (compile, decide, draft,
 * assess, choose, opening line).
 *
 *   1. The provider is asked for JSON in the strongest form it supports: a
 *      JSON schema where one is given and needed, else JSON mode.
 *   2. The answer is read leniently: text or a code fence around the JSON
 *      object is ignored. What counts is that the object passes the Zod schema.
 *   3. An answer that still cannot be used goes back to the model once, with
 *      what was wrong with it.
 */
import type { z } from "zod";
import type { ChatMessage, JsonSchemaFormat, LlmProvider } from "./providers/types.js";
import { LlmProviderError } from "./providers/openai-compatible.js";

export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export type JsonCallResult<T> =
  | { ok: true; value: T; usage?: TokenUsage }
  | { ok: false; error: string; statusCode?: number | null; retryAfterMs?: number };

export interface JsonCallInput<T> {
  messages: ChatMessage[];
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  temperature: number;
  /** Error prefix when the JSON does not pass the schema. */
  invalidLabel: string;
  jsonSchema?: JsonSchemaFormat;
}

/** The index after the object that opens at `start`, or -1 when it never closes. */
function objectEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return i + 1;
  }
  return -1;
}

/** Every JSON value an answer may mean: the whole text when it parses, else the outermost objects in it, in order. */
export function jsonCandidates(raw: string): unknown[] {
  try {
    return [JSON.parse(raw)];
  } catch {
    // Not pure JSON: look for objects inside the text.
  }
  const found: unknown[] = [];
  let attempts = 0;
  for (let i = raw.indexOf("{"); i !== -1 && attempts < 200; i = raw.indexOf("{", i)) {
    attempts++;
    const end = objectEnd(raw, i);
    if (end !== -1) {
      try {
        found.push(JSON.parse(raw.slice(i, end)));
        i = end;
        continue;
      } catch {
        // Braces in prose, such as {{name}}: try the next one.
      }
    }
    i++;
  }
  return found;
}

type ReadResult<T> = { ok: true; value: T } | { ok: false; error: string };

function readAnswer<T>(raw: string, input: JsonCallInput<T>): ReadResult<T> {
  const candidates = jsonCandidates(raw);
  let error: string | undefined;
  // Last first: a model that thinks out loud ends with its answer.
  for (const candidate of candidates.reverse()) {
    const v = input.schema.safeParse(candidate);
    if (v.success) return { ok: true, value: v.data };
    error ??= `${input.invalidLabel}: ${v.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`;
  }
  return { ok: false, error: error ?? `LLM returned invalid JSON: ${raw.slice(0, 200)}` };
}

function addUsage(a: TokenUsage | undefined, b: TokenUsage | undefined): TokenUsage | undefined {
  if (!a || !b) return a ?? b;
  return {
    prompt_tokens: a.prompt_tokens + b.prompt_tokens,
    completion_tokens: a.completion_tokens + b.completion_tokens,
    total_tokens: a.total_tokens + b.total_tokens,
  };
}

export async function completeJson<T>(provider: LlmProvider, input: JsonCallInput<T>): Promise<JsonCallResult<T>> {
  let messages = input.messages;
  let usage: TokenUsage | undefined;
  for (let attempt = 0; ; attempt++) {
    let raw: string;
    try {
      const r = await provider.complete({
        messages,
        temperature: input.temperature,
        response_format: { type: "json_object" },
        ...(input.jsonSchema && { json_schema: input.jsonSchema }),
      });
      raw = r.content;
      usage = addUsage(usage, r.usage);
    } catch (err) {
      return {
        ok: false,
        error: `LLM call failed: ${err instanceof Error ? err.message : String(err)}`,
        statusCode: err instanceof LlmProviderError ? err.statusCode : undefined,
        retryAfterMs: err instanceof LlmProviderError ? err.retryAfterMs : undefined,
      };
    }
    const read = readAnswer(raw, input);
    if (read.ok) return { ok: true, value: read.value, usage };
    if (attempt === 1) return read;
    messages = [
      ...input.messages,
      ...(raw.trim() ? [{ role: "assistant" as const, content: raw }] : []),
      {
        role: "user",
        content: `Your answer could not be used (${read.error.slice(0, 500)}). Answer again with only the JSON object described in the instructions: no explanation, no markdown, nothing before or after it.`,
      },
    ];
  }
}
