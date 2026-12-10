import { describe, expect, it } from "vitest";
import {
  PUBLISHABLE_PLACEHOLDER,
  SECRET_PLACEHOLDER,
  browserSnippet,
  curlSnippet,
  nodeSnippet,
  parseOrigin,
} from "../src/components/integration/snippets.js";

const ORIGIN = "https://claros.example.com";

describe("integration snippets", () => {
  it("fill in the key and the install's origin", () => {
    expect(nodeSnippet(ORIGIN, "clr_sk_abc")).toContain('const KEY = "clr_sk_abc"');
    expect(nodeSnippet(ORIGIN, "clr_sk_abc")).toContain(`const CLAROS = "${ORIGIN}"`);
    expect(curlSnippet(ORIGIN, "clr_sk_abc")).toContain("Bearer clr_sk_abc");
    expect(curlSnippet(ORIGIN, "clr_sk_abc")).toContain(`${ORIGIN}/v1/identify`);
    expect(browserSnippet(ORIGIN, "clr_pk_abc")).toContain(`claros("init", "clr_pk_abc", { endpoint: "${ORIGIN}" })`);
    expect(browserSnippet(ORIGIN, "clr_pk_abc")).toContain(`src="${ORIGIN}/claros.js"`);
  });

  it("name the kind of key in the placeholder", () => {
    expect(nodeSnippet(ORIGIN, null)).toContain(SECRET_PLACEHOLDER);
    expect(curlSnippet(ORIGIN, null)).toContain(SECRET_PLACEHOLDER);
    expect(browserSnippet(ORIGIN, null)).toContain(PUBLISHABLE_PLACEHOLDER);
  });

  it("identify then track signed_up", () => {
    for (const s of [nodeSnippet(ORIGIN, null), curlSnippet(ORIGIN, null), browserSnippet(ORIGIN, null)]) {
      expect(s.indexOf("identify")).toBeLessThan(s.indexOf("signed_up"));
    }
  });
});

describe("parseOrigin", () => {
  it("keeps scheme, host and port, adds https when missing", () => {
    expect(parseOrigin("app.example.com")).toBe("https://app.example.com");
    expect(parseOrigin(" https://app.example.com/signup?x=1 ")).toBe("https://app.example.com");
    expect(parseOrigin("http://localhost:5173")).toBe("http://localhost:5173");
  });

  it("refuses what is not a web origin", () => {
    expect(parseOrigin("")).toBeNull();
    expect(parseOrigin("ftp://example.com")).toBeNull();
    expect(parseOrigin("not a host")).toBeNull();
    expect(parseOrigin("intranet")).toBeNull();
  });
});
