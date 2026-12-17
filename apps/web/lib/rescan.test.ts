import assert from "node:assert/strict";
import { test } from "node:test";
import { boxIou, matchOccurrences, mergeAttributes, photoNeedsRescan, pixelBoxToNorm } from "./rescan.ts";

test("boxIou is 1 for identical boxes and 0 for disjoint boxes", () => {
  assert.equal(boxIou({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 10, h: 10 }), 1);
  assert.equal(boxIou({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 20, w: 10, h: 10 }), 0);
});

test("matchOccurrences pairs the same Han label with IoU >= 0.4 and leaves the rest unmatched", () => {
  const occurrences = [
    { id: 1, label: "連", bbox: [10, 10, 20, 20] as [number, number, number, number], font_type: null },
    { id: 2, label: "發", bbox: [40, 10, 20, 20] as [number, number, number, number], font_type: null },
  ];
  const vision = [
    { text: "連", x: 100, y: 100, w: 200, h: 200, font_type: "kaishu" as const },
    { text: "樓", x: 400, y: 100, w: 200, h: 200, font_type: "heiti" as const },
  ];
  const result = matchOccurrences(occurrences, vision, 100, 100);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].occurrenceId, 1);
  assert.equal(result.matches[0].font_type, "kaishu");
  assert.deepEqual(result.unmatchedOccurrenceIds, [2]);
});

test("mergeAttributes fills empty fonts and unions categories without overwriting", () => {
  const merged = mergeAttributes({
    existingFonts: [{ id: 1, font_type: "kaishu" }, { id: 2, font_type: null }],
    existingCategories: ["shop-signs"],
    matches: [
      { occurrenceId: 1, font_type: "heiti" },
      { occurrenceId: 2, font_type: "beiwei" },
    ],
    visionCategories: ["shop-signs", "neon", "unknown"],
  });
  assert.deepEqual(merged.fonts, [{ id: 2, font_type: "beiwei" }]);
  assert.deepEqual(merged.category_slugs, ["shop-signs", "neon"]);
});

test("mergeAttributes caps categories at 4 and keeps existing tags first", () => {
  const merged = mergeAttributes({
    existingFonts: [],
    existingCategories: ["shop-signs", "street-signs", "architecture"],
    matches: [],
    visionCategories: ["neon", "hand-painted"],
  });
  assert.deepEqual(merged.category_slugs, ["shop-signs", "street-signs", "architecture", "neon"]);
});

test("matchOccurrences leaves IoU under 0.4 unmatched and skips below half", () => {
  const low = matchOccurrences(
    [{ id: 1, label: "連", bbox: [0, 0, 100, 100], font_type: null }],
    [{ text: "連", x: 43, y: 0, w: 100, h: 100, font_type: "kaishu" }],
    1000,
    1000,
  );
  assert.ok(boxIou({ x: 0, y: 0, w: 100, h: 100 }, { x: 43, y: 0, w: 100, h: 100 }) < 0.4);
  assert.deepEqual(low.matches, []);
  assert.deepEqual(low.unmatchedOccurrenceIds, [1]);

  const half = matchOccurrences(
    [
      { id: 1, label: "連", bbox: [0, 0, 100, 100], font_type: null },
      { id: 2, label: "發", bbox: [500, 0, 100, 100], font_type: null },
    ],
    [{ text: "連", x: 0, y: 0, w: 100, h: 100, font_type: "kaishu" }],
    1000,
    1000,
  );
  assert.equal(half.matchRatio, 0.5);
  assert.equal(half.skip, false);

  const below = matchOccurrences(
    [
      { id: 1, label: "連", bbox: [0, 0, 100, 100], font_type: null },
      { id: 2, label: "發", bbox: [200, 0, 100, 100], font_type: null },
      { id: 3, label: "樓", bbox: [400, 0, 100, 100], font_type: null },
    ],
    [{ text: "連", x: 0, y: 0, w: 100, h: 100, font_type: "kaishu" }],
    1000,
    1000,
  );
  assert.equal(below.matches.length, 1);
  assert.equal(below.skip, true);
});

test("pixelBoxToNorm maps stored pixel boxes onto 0-1000", () => {
  assert.deepEqual(pixelBoxToNorm([10, 20, 30, 40], 100, 200), { x: 100, y: 100, w: 300, h: 200 });
});

test("photoNeedsRescan is true for missing fonts, empty categories, or no craft tag", () => {
  const craft = ["neon", "lightbox-acrylic", "carved-3d", "hand-painted"];
  assert.equal(photoNeedsRescan({ fonts: ["kaishu", null], categories: ["shop-signs", "neon"], craftSlugs: craft }), true);
  assert.equal(photoNeedsRescan({ fonts: ["kaishu"], categories: [], craftSlugs: craft }), true);
  assert.equal(photoNeedsRescan({ fonts: ["kaishu"], categories: ["shop-signs"], craftSlugs: craft }), true);
  assert.equal(photoNeedsRescan({ fonts: ["kaishu"], categories: ["shop-signs", "neon"], craftSlugs: craft }), false);
  assert.equal(photoNeedsRescan({
    fonts: ["kaishu"],
    categories: ["shop-signs", "street-signs", "architecture", "transit"],
    craftSlugs: craft,
  }), false);
  assert.equal(photoNeedsRescan({
    fonts: ["kaishu", null],
    categories: ["shop-signs", "street-signs", "architecture", "transit"],
    craftSlugs: craft,
  }), true);
});
