import { test } from "node:test";
import assert from "node:assert/strict";
import {
  centerInCrop,
  clampCropToRequired,
  fromPixels,
  fromVision,
  hasBoxChanges,
  initialSuggestions,
  inSelection,
  move,
  moveCrop,
  pixels,
  rectangle,
  remapRectToCrop,
  resizeByHandle,
  unmapRectFromCrop,
  unionRect,
  selectedNeighbor,
  visibleAt,
} from "./boxes.ts";
import { examples } from "./examples.ts";

test("one drag collects the four red characters, not the matching price list", () => {
  const boxes = examples.salon.boxes;
  const sign = rectangle(960, 300, 0, 100);
  assert.equal(boxes.filter(b => inSelection(b, sign)).map(b => b.text).join(""), "麗星髮廊");
  assert.equal(boxes.filter(b => visibleAt(b, 1)).length, 4);
  assert.ok(boxes.every(b => visibleAt(b, 4)));
});

test("the salon opens with just the four sign crops selected in reading order", () => {
  const boxes = initialSuggestions(examples.salon.boxes);
  assert.equal(boxes.filter(b => b.selected).map(b => b.text).join(""), "麗星髮廊");
  assert.equal(boxes.length, 12);
});

test("changing photos warns only for changed selections, crops, labels or new boxes", () => {
  const original = initialSuggestions(examples.salon.boxes).map((box, id) => ({ ...box, id }));
  const [first, ...rest] = original;
  assert.equal(hasBoxChanges(original, original, first), false);
  assert.equal(hasBoxChanges(original, [{ ...first }, ...rest]), false);
  assert.equal(hasBoxChanges(original, [{ ...first, selected: false }, ...rest]), true);
  assert.equal(hasBoxChanges(original, original, { ...first, w: first.w - 1 }), true);
  assert.equal(hasBoxChanges(original, [{ ...first, text: "美" }, ...rest]), true);
  assert.equal(hasBoxChanges(original, original, { ...first, id: 99 }), true);
});

test("rank recognized crops by confidence or weight, preserving ties and skipping empty labels", () => {
  const box_2d = [10, 20, 100, 110];
  const boxes = initialSuggestions(fromVision({ items: [
    { text: "廊", box_2d, confidence: 0.5 },
    { text: "麗", box_2d, weight: 0.9 },
    { text: "星", box_2d, confidence: 0.9 },
    { text: "", box_2d, confidence: 1 },
    { text: "髮", box_2d, confidence: "invalid", weight: 0.7 },
  ] }));
  assert.deepEqual(boxes.filter(b => b.selected).map(b => b.text), ["麗", "星", "髮", "廊"]);
});

test("when all lettering is small, start with the highest-ranked labeled crop", () => {
  const boxes = initialSuggestions(examples.salon.boxes.slice(4));
  assert.deepEqual(boxes.filter(b => b.selected).map(b => b.text), ["麗"]);
});

test("late suggestions do not add crops after manual selection has started", () => {
  assert.ok(initialSuggestions(examples.salon.boxes, false).every(b => !b.selected));
});

test("full-photo suggestions keep separate occurrences and source coordinates", () => {
  const boxes = fromVision({ items: [
    { text: "星", box_2d: [150, 250, 250, 500] },
    { text: "星", box_2d: [550, 600, 580, 640] },
    { text: "髮廊", box_2d: [120, 560, 290, 980] },
  ] });
  assert.equal(boxes.length, 2);
  assert.deepEqual(pixels(boxes[0], 3000, 4000), [750, 600, 750, 400]);
});

test("discard malformed suggestions and bound reverse drags and moves to the image", () => {
  assert.deepEqual(fromVision({ items: [null, { box_2d: [0, 0, 0, 0] }, { box_2d: ["a", 3, 4, 5] }] }), []);
  const box = rectangle(800, 900, 400, -10);
  assert.deepEqual(pixels(box, 1000, 1000), [400, 0, 400, 900]);
  assert.deepEqual(pixels(move(box, 500, 500), 1000, 1000), [600, 100, 400, 900]);
});

test("photo crop always contains selected boxes and remaps occurrences to cropped coordinates", () => {
  const required = unionRect([
    { x: 200, y: 300, w: 100, h: 100 },
    { x: 400, y: 350, w: 100, h: 100 },
  ]);
  assert.deepEqual(required, { x: 200, y: 300, w: 300, h: 150 });

  // Shrinking crop past required boxes expands to include them.
  const clamped = clampCropToRequired({ x: 250, y: 320, w: 150, h: 100 }, required);
  assert.deepEqual(clamped, { x: 200, y: 300, w: 300, h: 150 });

  // Moving a 500x500 crop keeps required inside it.
  const moved = moveCrop({ x: 100, y: 200, w: 500, h: 500 }, 200, 200, required);
  assert.deepEqual(moved, { x: 200, y: 300, w: 500, h: 500 });

  // Remap a box into the 500x500 crop at (100, 200) -> (200..400, 200..400 in crop 0..1000).
  const crop = { x: 100, y: 200, w: 500, h: 500 };
  const remapped = remapRectToCrop({ x: 200, y: 300, w: 100, h: 100 }, crop);
  assert.deepEqual(remapped, { x: 200, y: 200, w: 200, h: 200 });
  assert.deepEqual(unmapRectFromCrop(remapped, crop), { x: 200, y: 300, w: 100, h: 100 });
});

test("a scan keeps a box only when its center is inside the crop the user already set", () => {
  const crop = { x: 100, y: 200, w: 400, h: 300 };
  const inside = { x: 200, y: 300, w: 100, h: 80 };
  const straddling = { x: 420, y: 300, w: 120, h: 80 };
  const outside = { x: 700, y: 300, w: 100, h: 80 };
  assert.equal(centerInCrop(inside, crop), true);
  assert.equal(centerInCrop(straddling, crop), true);
  assert.equal(centerInCrop(outside, crop), false);
  assert.equal(centerInCrop(outside, { x: 0, y: 0, w: 1000, h: 1000 }), true);
});

test("edge handles move one side and corners still move both", () => {
  const box = { x: 100, y: 200, w: 300, h: 400 };
  assert.deepEqual(resizeByHandle(box, "n", 40, -50), { x: 100, y: 150, w: 300, h: 450 });
  assert.deepEqual(resizeByHandle(box, "e", 25, 80), { x: 100, y: 200, w: 325, h: 400 });
  assert.deepEqual(resizeByHandle(box, "s", -10, 30), { x: 100, y: 200, w: 300, h: 430 });
  assert.deepEqual(resizeByHandle(box, "w", -20, 15), { x: 80, y: 200, w: 320, h: 400 });
  assert.deepEqual(resizeByHandle(box, "se", 10, 20), { x: 100, y: 200, w: 310, h: 420 });
  assert.deepEqual(resizeByHandle(box, "nw", -10, -20), { x: 90, y: 180, w: 310, h: 420 });
});

test("review walks selected glyphs in tray order and stops at the ends", () => {
  const selected = [
    { id: 2, text: "連" },
    { id: 5, text: "發" },
    { id: 9, text: "樓" },
  ];
  assert.equal(selectedNeighbor(selected, 2, 1)?.text, "發");
  assert.equal(selectedNeighbor(selected, 5, -1)?.text, "連");
  assert.equal(selectedNeighbor(selected, 5, 1)?.text, "樓");
  assert.equal(selectedNeighbor(selected, 2, -1), undefined);
  assert.equal(selectedNeighbor(selected, 9, 1), undefined);
  assert.equal(selectedNeighbor(selected, 99, 1), undefined);
});

test("stored pixel boxes land back on the same board cells", () => {
  const stored = pixels({ x: 100, y: 200, w: 300, h: 400 }, 2400, 1600);
  assert.deepEqual(fromPixels(stored, 2400, 1600), { x: 100, y: 200, w: 300, h: 400 });
  assert.deepEqual(pixels(fromPixels(stored, 2400, 1600), 2400, 1600), stored);
});
