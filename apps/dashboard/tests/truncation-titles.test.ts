import { describe, expect, it } from "vitest";
import {
  AUTO_TITLE_ATTR,
  syncTruncationTitle,
  type TruncatableElement,
  type TruncationStyle,
} from "../src/lib/truncation-titles.js";

interface FakeOptions {
  text?: string;
  ellipsis?: boolean;
  clamp?: boolean;
  scrollWidth?: number;
  clientWidth?: number;
  scrollHeight?: number;
  clientHeight?: number;
  attrs?: Record<string, string>;
  parent?: Fake | null;
}

type Fake = TruncatableElement & { attrs: Record<string, string>; style: TruncationStyle };

function el(o: FakeOptions = {}): Fake {
  const attrs = { ...(o.attrs ?? {}) };
  return {
    attrs,
    style: {
      textOverflow: o.ellipsis ? "ellipsis" : "clip",
      overflowX: o.ellipsis ? "hidden" : "visible",
      webkitLineClamp: o.clamp ? "2" : "none",
    },
    scrollWidth: o.scrollWidth ?? 100,
    clientWidth: o.clientWidth ?? 100,
    scrollHeight: o.scrollHeight ?? 20,
    clientHeight: o.clientHeight ?? 20,
    textContent: o.text ?? "",
    parentElement: o.parent ?? null,
    hasAttribute: (name) => name in attrs,
    setAttribute: (name, value) => {
      attrs[name] = value;
    },
    removeAttribute: (name) => {
      delete attrs[name];
    },
  };
}

const read = (e: TruncatableElement) => (e as Fake).style;

describe("syncTruncationTitle", () => {
  it("sets the full text as title on a cut element", () => {
    const node = el({ ellipsis: true, scrollWidth: 300, text: "cancellation_confirmed_founding" });
    expect(syncTruncationTitle(node, read)).toBe(node);
    expect(node.attrs.title).toBe("cancellation_confirmed_founding");
    expect(AUTO_TITLE_ATTR in node.attrs).toBe(true);
  });

  it("leaves text that fits without a tooltip", () => {
    const node = el({ ellipsis: true, text: "short" });
    expect(syncTruncationTitle(node, read)).toBeNull();
    expect("title" in node.attrs).toBe(false);
  });

  it("finds the cutting ancestor of the hovered node", () => {
    const row = el({ ellipsis: true, scrollWidth: 300, text: "Subscription ended, step 1" });
    const link = el({ parent: row, text: "Subscription ended" });
    expect(syncTruncationTitle(link, read)).toBe(row);
    expect(row.attrs.title).toBe("Subscription ended, step 1");
  });

  it("covers line-clamped text", () => {
    const node = el({ clamp: true, scrollHeight: 80, clientHeight: 40, text: "a long\n  note" });
    syncTruncationTitle(node, read);
    expect(node.attrs.title).toBe("a long note");
  });

  it("never replaces a title the component wrote", () => {
    const node = el({ ellipsis: true, scrollWidth: 300, text: "abc", attrs: { title: "Own title" } });
    expect(syncTruncationTitle(node, read)).toBeNull();
    expect(node.attrs.title).toBe("Own title");
  });

  it("refreshes its own title when the content changed", () => {
    const node = el({ ellipsis: true, scrollWidth: 300, text: "new value", attrs: { title: "old value", [AUTO_TITLE_ATTR]: "" } });
    syncTruncationTitle(node, read);
    expect(node.attrs.title).toBe("new value");
  });

  it("removes its own title once the text fits again", () => {
    const node = el({ ellipsis: true, text: "fits now", attrs: { title: "fits now", [AUTO_TITLE_ATTR]: "" } });
    syncTruncationTitle(node, read);
    expect(node.attrs).toEqual({});
  });

  it("looks past a fitting inner element to a cut outer one", () => {
    const outer = el({ ellipsis: true, scrollWidth: 300, text: "sent Welcome flow" });
    const inner = el({ ellipsis: true, parent: outer, text: "Welcome flow" });
    expect(syncTruncationTitle(inner, read)).toBe(outer);
  });

  it("ignores elements that do not cut text", () => {
    const node = el({ scrollWidth: 300, text: "overflowing but not truncating" });
    expect(syncTruncationTitle(node, read)).toBeNull();
    expect(node.attrs).toEqual({});
  });
});
