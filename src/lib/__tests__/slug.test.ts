import { describe, expect, it } from "vitest";
import { slugify } from "../slug";

describe("slugify()", () => {
  it("lowercases and hyphenates", () => {
    expect(slugify("Glow Salon & Spa")).toBe("glow-salon-spa");
  });

  it("trims leading/trailing hyphens produced by punctuation", () => {
    expect(slugify("  --Fresh Cuts--  ")).toBe("fresh-cuts");
  });

  it("falls back to a placeholder for input with no alphanumerics", () => {
    expect(slugify("!!!")).toBe("org");
  });
});
