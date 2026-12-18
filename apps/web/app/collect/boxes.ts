// All boxes use 0–1000 coordinates relative to the full photograph, independent of zoom.
export const FONT_TYPE_SLUGS = [
  "kaishu",
  "beiwei",
  "lishu",
  "xingcao",
  "zhuanshu",
  "songming",
  "heiti",
  "yuanti",
  "meishuzi",
] as const;

export type FontTypeSlug = (typeof FONT_TYPE_SLUGS)[number];

export function isFontTypeSlug(value: unknown): value is FontTypeSlug {
  return typeof value === "string" && (FONT_TYPE_SLUGS as readonly string[]).includes(value);
}

export type Rect = { x: number; y: number; w: number; h: number };
export type Suggestion = Rect & {
  text: string;
  group?: string;
  font_type?: FontTypeSlug;
  confidence?: number;
  weight?: number;
};
export type Box = Suggestion & { id: number; selected: boolean; raw?: string; vision?: boolean };
export const FULL_RECT: Rect = { x: 0, y: 0, w: 1000, h: 1000 };
const clamp = (n: number, max = 1000) => Math.max(0, Math.min(max, n));

export function isCropped(crop: Rect): boolean {
  return crop.x > 0 || crop.y > 0 || crop.w < 1000 || crop.h < 1000;
}

export function unionRect(rects: readonly Rect[]): Rect | null {
  if (!rects.length) return null;
  let left = 1000, top = 1000, right = 0, bottom = 0;
  for (const r of rects) {
    left = Math.min(left, r.x);
    top = Math.min(top, r.y);
    right = Math.max(right, r.x + r.w);
    bottom = Math.max(bottom, r.y + r.h);
  }
  return rectangle(left, top, right, bottom);
}

/** Clamp or expand a crop rectangle so it stays within 0..1000 and always contains required. */
export function clampCropToRequired(crop: Rect, required: Rect | null, minSize = 20): Rect {
  let left = clamp(crop.x);
  let top = clamp(crop.y);
  let right = clamp(crop.x + crop.w);
  let bottom = clamp(crop.y + crop.h);
  if (required) {
    left = Math.min(left, clamp(required.x));
    top = Math.min(top, clamp(required.y));
    right = Math.max(right, clamp(required.x + required.w));
    bottom = Math.max(bottom, clamp(required.y + required.h));
  }
  if (right - left < minSize) {
    right = clamp(left + minSize);
    left = clamp(right - minSize);
  }
  if (bottom - top < minSize) {
    bottom = clamp(top + minSize);
    top = clamp(bottom - minSize);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Move a crop box while keeping required inside it and staying within 0..1000. */
export function moveCrop(crop: Rect, dx: number, dy: number, required: Rect | null): Rect {
  let minX = 0, maxX = 1000 - crop.w;
  let minY = 0, maxY = 1000 - crop.h;
  if (required) {
    minX = Math.max(minX, required.x + required.w - crop.w);
    maxX = Math.min(maxX, required.x);
    minY = Math.max(minY, required.y + required.h - crop.h);
    maxY = Math.min(maxY, required.y);
  }
  const x = Math.max(minX, Math.min(maxX, crop.x + dx));
  const y = Math.max(minY, Math.min(maxY, crop.y + dy));
  return { x, y, w: crop.w, h: crop.h };
}

/** True when the box center lies inside the crop. A full-photo crop keeps every box. */
export function centerInCrop(rect: Rect, crop: Rect): boolean {
  if (!isCropped(crop)) return true;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  return cx >= crop.x && cx <= crop.x + crop.w && cy >= crop.y && cy <= crop.y + crop.h;
}

/** Resize from a corner (both axes) or an edge (one axis). `handle` is n,e,s,w or a corner pair. */
export function resizeByHandle(rect: Rect, handle: string, dx: number, dy: number): Rect {
  const west = handle.includes("w");
  const east = handle.includes("e");
  const north = handle.includes("n");
  const south = handle.includes("s");
  const { x, y, w, h } = rect;
  return rectangle(
    x + (west ? w : 0),
    y + (north ? h : 0),
    x + (west ? 0 : w) + (east || west ? dx : 0),
    y + (north ? 0 : h) + (north || south ? dy : 0),
  );
}

/** Convert a full-photo 0..1000 rect into crop-relative 0..1000 coordinates. */
export function remapRectToCrop(rect: Rect, crop: Rect): Rect {
  if (!isCropped(crop)) return rect;
  const left = ((rect.x - crop.x) / crop.w) * 1000;
  const top = ((rect.y - crop.y) / crop.h) * 1000;
  const right = ((rect.x + rect.w - crop.x) / crop.w) * 1000;
  const bottom = ((rect.y + rect.h - crop.y) / crop.h) * 1000;
  return rectangle(left, top, right, bottom);
}

/** Convert a crop-relative 0..1000 rect back into full-photo 0..1000 coordinates. */
export function unmapRectFromCrop(rect: Rect, crop: Rect): Rect {
  if (!isCropped(crop)) return rect;
  return {
    x: crop.x + (rect.x * crop.w) / 1000,
    y: crop.y + (rect.y * crop.h) / 1000,
    w: (rect.w * crop.w) / 1000,
    h: (rect.h * crop.h) / 1000,
  };
}

export function rectangle(x1: number, y1: number, x2: number, y2: number): Rect {
  const x = clamp(Math.min(x1, x2));
  const y = clamp(Math.min(y1, y2));
  return { x, y, w: clamp(Math.max(x1, x2)) - x, h: clamp(Math.max(y1, y2)) - y };
}

export function move({ x, y, w, h }: Rect, dx: number, dy: number): Rect {
  return { x: clamp(x + dx, 1000 - w), y: clamp(y + dy, 1000 - h), w, h };
}

export type Frame = [number, number, number, number];

export function pixels({ x, y, w, h }: Rect, width: number, height: number): Frame {
  const left = Math.floor(x * width / 1000);
  const top = Math.floor(y * height / 1000);
  return [left, top, Math.ceil((x + w) * width / 1000) - left, Math.ceil((y + h) * height / 1000) - top];
}

/** Map a stored pixel box back onto the 0–1000 board. Inverse of `pixels` for integer boxes. */
export function fromPixels([x, y, w, h]: Frame, width: number, height: number): Rect {
  return { x: x * 1000 / width, y: y * 1000 / height, w: w * 1000 / width, h: h * 1000 / height };
}

export function inSelection(box: Rect, selection: Rect) {
  const x = box.x + box.w / 2, y = box.y + box.h / 2;
  return x >= selection.x && x <= selection.x + selection.w &&
    y >= selection.y && y <= selection.y + selection.h;
}

export function visibleAt(box: Rect, zoom: number) {
  return zoom >= 4 || Math.min(box.w, box.h) * zoom >= 32;
}

export function initialSuggestions(results: Suggestion[], autoSelect = true) {
  const priority = (b: Suggestion) => b.confidence ?? b.weight ?? -1;
  const ranked = [...results].sort((a, b) => priority(b) - priority(a));
  const boxes = ranked.map(b => ({ ...b, selected: autoSelect && !!b.text && visibleAt(b, 1) }));
  if (autoSelect && !boxes.some(b => b.selected)) {
    const first = boxes.find(b => b.text);
    if (first) first.selected = true;
  }
  return boxes;
}

export function selectedNeighbor<T extends { id: number }>(
  selected: readonly T[],
  currentId: number,
  step: -1 | 1,
): T | undefined {
  const i = selected.findIndex(b => b.id === currentId);
  return i < 0 ? undefined : selected[i + step];
}

export function hasBoxChanges(original: Box[], boxes: Box[], draft?: Box) {
  if (boxes.length !== original.length) return true;
  return (draft ? [...boxes, draft] : boxes).some(box => {
    const start = original.find(b => b.id === box.id);
    return !start || box.selected !== start.selected || box.text !== start.text ||
      (box.font_type ?? "") !== (start.font_type ?? "") ||
      box.x !== start.x || box.y !== start.y || box.w !== start.w || box.h !== start.h;
  });
}

function score(value: unknown) {
  return typeof value === "number" && value >= 0 && value <= 1 ? value : undefined;
}

export function fromVision(data: unknown) {
  if (!data || typeof data !== "object" || !("items" in data) || !Array.isArray(data.items)) {
    throw new Error("Invalid vision response");
  }
  const boxes: Suggestion[] = [];
  for (const item of data.items.slice(0, 40)) {
    const coords = item?.box_2d;
    if (!Array.isArray(coords) || coords.length !== 4 || !coords.every(Number.isFinite)) continue;
    const [top, left, bottom, right] = coords;
    const box = rectangle(left, top, right, bottom);
    const text = typeof item.text === "string" ? item.text.trim() : "";
    if (text && !/^\p{Script=Han}\p{Variation_Selector}?$/u.test(text)) continue;
    if (box.w && box.h) boxes.push({
      ...box, text, group: typeof item.group === "string" ? item.group.slice(0, 160) : "",
      ...(isFontTypeSlug(item.font_type) ? { font_type: item.font_type } : {}),
      confidence: score(item.confidence), weight: score(item.weight),
    });
  }
  return boxes;
}
