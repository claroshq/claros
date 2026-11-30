import { describe, expect, it } from "vitest";
import { forceColorScheme } from "../src/lib/email-color-scheme.js";

const html = `<html><head><style>
@media (prefers-color-scheme: dark) { .a { color: #fff !important; } }
@media only screen and (max-width: 600px) { .pad { padding: 0 !important; } }
@media (prefers-color-scheme:light) { .b { color: #000; } }
</style></head><body><p>prefers-color-scheme: dark (prefers-color-scheme: dark)</p></body></html>`;

describe("forceColorScheme", () => {
  it("turns the dark design on for dark and off for light", () => {
    const dark = forceColorScheme(html, "dark");
    expect(dark).toContain("@media (min-width: 0px) { .a");
    expect(dark).toContain("@media (max-width: 0px) { .b");
    const light = forceColorScheme(html, "light");
    expect(light).toContain("@media (max-width: 0px) { .a");
    expect(light).toContain("@media (min-width: 0px) { .b");
  });

  it("leaves other media queries and text outside <style> alone", () => {
    const out = forceColorScheme(html, "dark");
    expect(out).toContain("@media only screen and (max-width: 600px)");
    expect(out).toContain("<p>prefers-color-scheme: dark (prefers-color-scheme: dark)</p>");
  });

  it("returns HTML without style blocks unchanged", () => {
    expect(forceColorScheme("<p>hi</p>", "dark")).toBe("<p>hi</p>");
  });
});
