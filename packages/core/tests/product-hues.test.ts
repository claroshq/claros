import { describe, expect, it } from "vitest";
import { PRODUCT_HUES, hashProductHue, isProductHue, newProductHue, productHue } from "../src/product-hues.js";

describe("product hues", () => {
  it("uses the stored hue, else the one derived from the id", () => {
    expect(productHue({ id: "a", hue: PRODUCT_HUES[5] })).toBe(PRODUCT_HUES[5]);
    expect(productHue({ id: "a", hue: null })).toBe(hashProductHue("a"));
    expect(productHue({ id: "a", hue: 37 })).toBe(hashProductHue("a"));
    for (const id of ["a", "tenant-1", ""]) expect(PRODUCT_HUES).toContain(hashProductHue(id));
  });

  it("accepts palette hues only", () => {
    expect(isProductHue(37)).toBe(false);
    expect(isProductHue(PRODUCT_HUES[3])).toBe(true);
  });

  it("picks the least used hue for a new product, palette order on a tie", () => {
    expect(newProductHue([])).toBe(PRODUCT_HUES[0]);
    expect(newProductHue([PRODUCT_HUES[0], PRODUCT_HUES[1]])).toBe(PRODUCT_HUES[2]);
    expect(newProductHue([...PRODUCT_HUES, PRODUCT_HUES[0]])).toBe(PRODUCT_HUES[1]);
  });
});
