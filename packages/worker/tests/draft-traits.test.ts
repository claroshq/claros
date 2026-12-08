import { describe, it, expect } from "vitest";
import { draftTraits, DRAFT_TRAIT_MAX_CHARS } from "../src/content.js";

describe("draftTraits (settings.brain.draft_traits)", () => {
  const settings = { brain: { draft_traits: ["plan_name", "seats", "trial", "missing", "obj", "blank", "plan_name"] } };

  it("keeps listed scalar traits in the listed order and leaves the rest out", () => {
    const props = { seats: 3, plan_name: "Pro", trial: false, obj: { a: 1 }, blank: "  ", secret: "x" };
    expect(draftTraits(settings, props)).toEqual({ plan_name: "Pro", seats: "3", trial: "false" });
    expect(Object.keys(draftTraits(settings, props)!)).toEqual(["plan_name", "seats", "trial"]);
  });

  it("cuts a long value", () => {
    const v = draftTraits({ brain: { draft_traits: ["note"] } }, { note: "x".repeat(500) })!.note!;
    expect(v.length).toBe(DRAFT_TRAIT_MAX_CHARS + 3);
  });

  it("is undefined without the setting, without properties or with nothing to show", () => {
    expect(draftTraits({}, { plan_name: "Pro" })).toBeUndefined();
    expect(draftTraits(settings, undefined)).toBeUndefined();
    expect(draftTraits(settings, { other: 1 })).toBeUndefined();
  });
});
