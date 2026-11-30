import { describe, expect, it } from "vitest";
import { resumeStudioSession } from "../src/lib/studio-session.js";

const saved = { source: "<new/>", width: "narrow", name: "Banner" };

describe("resumeStudioSession", () => {
  it("starts fresh without a stored copy", () => {
    const r = resumeStudioSession(null, saved);
    expect(r.session).toMatchObject({ source: "<new/>", undo: [], messages: [], base: "<new/>" });
    expect(r.restored).toBe(false);
  });

  it("follows the saved template when no change was applied (built-in updated by an upgrade)", () => {
    const stored = { source: "<old/>", width: "narrow", name: "Banner", messages: [{ role: "user" }], undo: [] };
    const r = resumeStudioSession(stored, saved);
    expect(r.session.source).toBe("<new/>");
    expect(r.session.messages).toHaveLength(1);
    expect(r.restored).toBe(false);
    expect(r.outdated).toBe(false);
  });

  it("keeps applied changes and says when they rest on an earlier version", () => {
    const edited = { source: "<edited/>", width: "narrow", name: "Banner", messages: [], undo: ["<old/>"], base: "<old/>" };
    expect(resumeStudioSession(edited, saved)).toMatchObject({ restored: true, outdated: true, session: { source: "<edited/>" } });
    expect(resumeStudioSession({ ...edited, base: "<new/>" }, saved)).toMatchObject({ restored: true, outdated: false });
    const legacy = { ...edited, base: undefined };
    expect(resumeStudioSession(legacy, saved)).toMatchObject({ restored: true, outdated: false });
  });
});
