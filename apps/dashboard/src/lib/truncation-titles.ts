/**
 * Full-text tooltips for every truncated text in the dashboard.
 *
 * Names, addresses, template refs and URLs are cut with an ellipsis where a
 * card, rail or table cell is too narrow (`truncate`, `line-clamp-*`). The
 * cut text has to stay readable, so the element gets its full text as a
 * native `title` tooltip.
 *
 * One mouseover listener on the document does this for the whole app, so no
 * component has to remember it: when the pointer enters an element that cuts
 * its text (itself or a near ancestor), and the text is actually cut at that
 * moment, the listener sets `title` to the element's full text. Text that
 * fits gets no tooltip.
 *
 * A title the listener set is marked with `data-truncation-title` and is
 * refreshed on every hover, so it follows the content and goes away when the
 * text fits again (wider window, shorter value). A title a component set
 * itself is never touched.
 */

/** Marks a title this module set, as opposed to one a component wrote. */
export const AUTO_TITLE_ATTR = "data-truncation-title";

/** How far up from the hovered node to look for the element that cuts the text. */
const MAX_DEPTH = 6;

/** The parts of an element the tooltip logic reads and writes. */
export interface TruncatableElement {
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
  textContent: string | null;
  parentElement: TruncatableElement | null;
  hasAttribute(name: string): boolean;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

/** The computed style properties that decide whether an element cuts its text. */
export interface TruncationStyle {
  textOverflow: string;
  overflowX: string;
  webkitLineClamp: string;
}

export type StyleReader = (el: TruncatableElement) => TruncationStyle;

/** True when the element is styled to cut overflowing text with an ellipsis. */
function cutsText(style: TruncationStyle): boolean {
  if (style.textOverflow === "ellipsis" && style.overflowX !== "visible") return true;
  return style.webkitLineClamp !== "" && style.webkitLineClamp !== "none";
}

/** True when part of the element's text is hidden right now. */
function isCut(el: TruncatableElement): boolean {
  // One pixel of slack on height: line boxes round differently per font.
  return el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1;
}

/**
 * Updates the tooltip for the hovered node. Walks up from `target` to the
 * nearest element that cuts its text; sets its title when the text is cut,
 * clears a title set earlier when it is not. Returns the element that got a
 * title, or null.
 */
export function syncTruncationTitle(target: TruncatableElement | null, readStyle: StyleReader): TruncatableElement | null {
  let el = target;
  for (let depth = 0; el && depth < MAX_DEPTH; depth++, el = el.parentElement) {
    if (!cutsText(readStyle(el))) continue;
    const auto = el.hasAttribute(AUTO_TITLE_ATTR);
    if (!isCut(el)) {
      if (auto) {
        el.removeAttribute("title");
        el.removeAttribute(AUTO_TITLE_ATTR);
      }
      // A fitting inner element can sit inside a cut outer one: keep looking.
      continue;
    }
    // A title written by the component wins.
    if (el.hasAttribute("title") && !auto) return null;
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text) return null;
    el.setAttribute("title", text);
    el.setAttribute(AUTO_TITLE_ATTR, "");
    return el;
  }
  return null;
}

/** Installs the listener once on the document. Returns a function that removes it. */
export function installTruncationTitles(doc: Document = document): () => void {
  const view = doc.defaultView;
  if (!view) return () => {};
  const readStyle: StyleReader = (el) => view.getComputedStyle(el as unknown as Element) as unknown as TruncationStyle;
  const onOver = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof view.Element)) return;
    syncTruncationTitle(target as unknown as TruncatableElement, readStyle);
  };
  doc.addEventListener("mouseover", onOver, { capture: true, passive: true });
  return () => doc.removeEventListener("mouseover", onOver, { capture: true });
}
