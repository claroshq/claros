import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { completeJson, jsonCandidates } from "../src/complete-json.js";
import { chooseCandidate } from "../src/opening-choose.js";
import { LlmProviderError } from "../src/providers/openai-compatible.js";
import type { CompletionOptions } from "../src/providers/types.js";
import type { DraftPromptContext } from "../src/prompts/draft.js";

function provider(...answers: Array<string | Error>) {
  const complete = vi.fn(async (_o: CompletionOptions) => {
    const a = answers.shift()!;
    if (a instanceof Error) throw a;
    return { content: a, usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 } };
  });
  return { complete };
}

const input = {
  messages: [{ role: "user" as const, content: "pick" }],
  schema: z.object({ choice: z.string() }),
  temperature: 0,
  invalidLabel: "LLM output invalid",
};

describe("jsonCandidates", () => {
  it("ignores text, fences and prose braces around the object", () => {
    expect(jsonCandidates('Hi {{name}}:\n```json\n{"a":"} {"}\n```\nDone.')).toEqual([{ a: "} {" }]);
  });
  it("finds nothing in prose or a cut-off object", () => {
    expect(jsonCandidates('Looking at this contact: {"a": "b')).toEqual([]);
  });
});

describe("completeJson", () => {
  it("reads the answer after the model thinks out loud", async () => {
    const p = provider('Looking at this contact, not {"choice":"a"}.\n\n{"choice":"b"}');
    expect(await completeJson(p, input)).toMatchObject({ ok: true, value: { choice: "b" } });
    expect(p.complete).toHaveBeenCalledTimes(1);
  });
  it("sends an unusable answer back once and adds up the usage", async () => {
    const p = provider("Looking at this contact", '{"choice":"b"}');
    expect(await completeJson(p, input)).toMatchObject({ ok: true, value: { choice: "b" }, usage: { total_tokens: 6 } });
    expect(p.complete.mock.calls[1]![0].messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
  });
  it("does not echo an empty answer", async () => {
    const p = provider("", '{"choice":"b"}');
    expect((await completeJson(p, input)).ok).toBe(true);
    expect(p.complete.mock.calls[1]![0].messages.map((m) => m.role)).toEqual(["user", "user"]);
  });
  it("fails after the second unusable answer", async () => {
    const p = provider("no", '{"x":1}');
    expect(await completeJson(p, input)).toMatchObject({ ok: false, error: expect.stringContaining("LLM output invalid: choice") });
    expect(p.complete).toHaveBeenCalledTimes(2);
  });
  it("keeps the provider status when the second call fails", async () => {
    const p = provider("no", new LlmProviderError("slow down", 429, true, 30_000));
    expect(await completeJson(p, input)).toMatchObject({ ok: false, statusCode: 429, retryAfterMs: 30_000 });
  });
});

describe("chooseCandidate", () => {
  it("limits the schema to the candidates, plus none when allowed", async () => {
    const choices = async (allowNone: boolean) => {
      const p = provider('{"choice":"a","reason":"r"}');
      await chooseCandidate(p, { ctx: {} as DraftPromptContext, candidates: [{ action_type: "a" }, { action_type: "b" }], allowNone });
      return (p.complete.mock.calls[0]![0].json_schema!.schema as any).properties.choice.enum;
    };
    expect(await choices(true)).toEqual(["a", "b", "none"]);
    expect(await choices(false)).toEqual(["a", "b"]);
  });
});
