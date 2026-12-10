import { describe, expect, it } from "vitest";
import { setupProgress, type SetupFacts } from "../src/setup-progress.js";

const none: SetupFacts = {
  encryptionKey: true,
  signingKey: true,
  transport: false,
  postalAddress: false,
  activeFlow: false,
  eventKey: false,
  firstEvent: false,
  llm: false,
};

describe("setupProgress", () => {
  it("counts the five required steps of a fresh install and starts at sending", () => {
    const p = setupProgress(none);
    expect(p.steps.map((s) => s.id)).toEqual(["sending", "postal", "flow", "connect", "first_event", "ai"]);
    expect(p).toMatchObject({ doneCount: 0, totalCount: 5, complete: false, next: "sending" });
  });

  it("puts a missing server key first, as a required step", () => {
    const p = setupProgress({ ...none, signingKey: false });
    expect(p.steps[0]).toEqual({ id: "server_keys", done: false, optional: false });
    expect(p).toMatchObject({ totalCount: 6, next: "server_keys" });
  });

  it("moves to the first step not done, in order", () => {
    expect(setupProgress({ ...none, transport: true, activeFlow: true }).next).toBe("postal");
  });

  it("is complete without an LLM; then suggests the optional AI step", () => {
    const p = setupProgress({ ...none, transport: true, postalAddress: true, activeFlow: true, eventKey: true, firstEvent: true });
    expect(p).toMatchObject({ doneCount: 5, complete: true, next: "ai" });
    expect(setupProgress({ ...none, transport: true, postalAddress: true, activeFlow: true, eventKey: true, firstEvent: true, llm: true }).next).toBeNull();
  });
});
