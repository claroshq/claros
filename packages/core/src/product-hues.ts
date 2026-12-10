/**
 * Product identity colors: the dot next to a product's name in the
 * dashboard's product switcher, picker and Settings, Products.
 *
 * A color is a hue from PRODUCT_HUES (the dashboard renders it as
 * oklch(L C hue) with theme-dependent L and C). The hues stay clear of the
 * semantic hues (success 185, warning 72-82, danger 27) and coral pop
 * (35-40), so a product dot never reads as a status.
 *
 * Stored as tenants.settings.product_hue. A new product is given the least
 * used hue when it is created, so products differ while the palette lasts;
 * it can be changed in Settings, Products. A product without one (created
 * before colors were stored) keeps the hue derived from its id, as before.
 *
 * apps/dashboard/src/product-entry.ts keeps a copy of the palette (the
 * dashboard does not depend on @claros/core); a dashboard test checks both
 * are the same.
 */

export const PRODUCT_HUES = [225, 255, 285, 315, 345, 140, 110] as const;

export function isProductHue(value: unknown): value is number {
  return typeof value === "number" && (PRODUCT_HUES as readonly number[]).includes(value);
}

/** The least used palette hue (first in palette order on a tie). */
function freeHue(used: Map<number, number>): number {
  let best: number = PRODUCT_HUES[0];
  let bestCount = Infinity;
  for (const hue of PRODUCT_HUES) {
    const n = used.get(hue) ?? 0;
    if (n < bestCount) {
      best = hue;
      bestCount = n;
    }
  }
  return best;
}

/** The hue derived from a product id: the color of a product with none stored. */
export function hashProductHue(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PRODUCT_HUES[h % PRODUCT_HUES.length]!;
}

/** A product's color: its stored hue, else the one derived from its id. */
export function productHue(product: { id: string; hue: number | null }): number {
  return isProductHue(product.hue) ? product.hue : hashProductHue(product.id);
}

/** The hue for a new product: the least used one among the existing products' colors. */
export function newProductHue(existing: Iterable<number>): number {
  const used = new Map<number, number>();
  for (const hue of existing) used.set(hue, (used.get(hue) ?? 0) + 1);
  return freeHue(used);
}
