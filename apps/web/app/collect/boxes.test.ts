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
  overlap,
  geometricOrder,
  readingOrder,
  withoutDuplicates,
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

const box = (x: number, y: number, w = 100, h = 100) => ({ x, y, w, h });

test("reading order scans a horizontal sign left to right, row by row", () => {
  const a = box(100, 100), b = box(220, 110), c = box(340, 95), d = box(120, 300);
  // Ranked by confidence, the AI might return them as c, d, a, b.
  assert.deepEqual(geometricOrder([c, d, a, b]), [a, b, c, d]);
});

test("reading order scans a vertical sign by columns, right to left", () => {
  const r1 = box(600, 100), r2 = box(605, 220), r3 = box(598, 340);
  const l1 = box(450, 100), l2 = box(452, 220), l3 = box(448, 340);
  assert.deepEqual(geometricOrder([l2, r3, l1, r1, l3, r2]), [r1, r2, r3, l1, l2, l3]);
});

test("reading order uses photo aspect to tell a wide row from a tall column", () => {
  // Two boxes side by side in 0–1000 space; on a very tall photo (aspect 0.2)
  // the run is physically narrow, so it is still read left to right as one row.
  const left = box(100, 100, 100, 40), right = box(220, 100, 100, 40);
  assert.deepEqual(geometricOrder([right, left], 0.2), [left, right]);
  // A single tall column reads top to bottom.
  const top = box(100, 100, 40, 100), bottom = box(100, 260, 40, 100);
  assert.deepEqual(geometricOrder([bottom, top], 1), [top, bottom]);
});

test("overlap and duplicate removal keep only new boxes", () => {
  assert.equal(overlap(box(0, 0), box(0, 0)), 1);
  assert.equal(overlap(box(0, 0), box(200, 0)), 0);
  const existing = [box(100, 100)];
  const fresh = withoutDuplicates([box(105, 102), box(400, 400)], existing);
  assert.deepEqual(fresh, [box(400, 400)]);
});

test("reading order keeps the AI sequence for a right-to-left plaque and couplets", () => {
  // Plaque 龍慶堂 read right to left, then the right couplet, then the left one.
  const lintel = [box(560, 50, 90, 90), box(450, 50, 90, 90), box(340, 50, 90, 90)];
  const right = [box(700, 200, 50, 60), box(700, 270, 50, 60)];
  const left = [box(250, 200, 50, 60), box(250, 270, 50, 60)];
  const ai = [...lintel, ...right, ...left].map((b, seq) => ({ ...b, seq }));
  const shuffled = [ai[4], ai[0], ai[6], ai[2], ai[5], ai[1], ai[3]];
  assert.deepEqual(readingOrder(shuffled), ai);
});

test("reading order slots a hand-drawn box after its nearest AI neighbour", () => {
  const ai = [box(100, 100), box(220, 100), box(460, 100)].map((b, seq) => ({ ...b, seq }));
  const drawn = box(340, 100);
  assert.deepEqual(readingOrder([drawn, ...ai]), [ai[0], ai[1], drawn, ai[2]]);
});
