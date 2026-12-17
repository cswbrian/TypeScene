import { isFontTypeSlug, type FontTypeSlug } from "../app/collect/boxes.ts";
import { VISION_CATEGORIES } from "./vision.ts";

export type NormBox = { x: number; y: number; w: number; h: number };
export type PixelBox = [number, number, number, number];

export const MATCH_IOU = 0.4;
export const MIN_MATCH_RATIO = 0.5;
export const MAX_CATEGORY_SLUGS = 4;

export function boxIou(a: NormBox, b: NormBox): number {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  const iw = Math.max(0, right - left);
  const ih = Math.max(0, bottom - top);
  const inter = iw * ih;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

export function pixelBoxToNorm(bbox: PixelBox, width: number, height: number): NormBox {
  return {
    x: (bbox[0] * 1000) / width,
    y: (bbox[1] * 1000) / height,
    w: (bbox[2] * 1000) / width,
    h: (bbox[3] * 1000) / height,
  };
}

export function matchOccurrences(
  occurrences: { id: number; label: string; bbox: PixelBox; font_type: string | null }[],
  vision: { text: string; x: number; y: number; w: number; h: number; font_type?: FontTypeSlug }[],
  width: number,
  height: number,
) {
  const used = new Set<number>();
  const matches: { occurrenceId: number; font_type: FontTypeSlug | null; iou: number }[] = [];
  const unmatchedOccurrenceIds: number[] = [];

  for (const occ of occurrences) {
    const occBox = pixelBoxToNorm(occ.bbox, width, height);
    let best: { index: number; iou: number; font_type: FontTypeSlug | null } | null = null;
    for (const [index, box] of vision.entries()) {
      if (used.has(index) || box.text !== occ.label) continue;
      const iou = boxIou(occBox, box);
      if (iou < MATCH_IOU) continue;
      if (!best || iou > best.iou) {
        best = { index, iou, font_type: box.font_type && isFontTypeSlug(box.font_type) ? box.font_type : null };
      }
    }
    if (!best) {
      unmatchedOccurrenceIds.push(occ.id);
      continue;
    }
    used.add(best.index);
    matches.push({ occurrenceId: occ.id, font_type: best.font_type, iou: best.iou });
  }

  const matchRatio = occurrences.length ? matches.length / occurrences.length : 0;
  return { matches, unmatchedOccurrenceIds, matchRatio, skip: matchRatio < MIN_MATCH_RATIO };
}

export function mergeAttributes(params: {
  existingFonts: { id: number; font_type: string | null }[];
  existingCategories: string[];
  matches: { occurrenceId: number; font_type: FontTypeSlug | null }[];
  visionCategories: string[];
}) {
  const fontById = new Map(params.existingFonts.map(f => [f.id, f.font_type]));
  const fonts: { id: number; font_type: FontTypeSlug }[] = [];
  for (const match of params.matches) {
    const current = fontById.get(match.occurrenceId);
    if (current) continue;
    if (match.font_type && isFontTypeSlug(match.font_type)) {
      fonts.push({ id: match.occurrenceId, font_type: match.font_type });
    }
  }

  const allowed = new Set<string>(VISION_CATEGORIES);
  const category_slugs = [...params.existingCategories];
  for (const slug of params.visionCategories) {
    if (!allowed.has(slug) || category_slugs.includes(slug)) continue;
    if (category_slugs.length >= MAX_CATEGORY_SLUGS) break;
    category_slugs.push(slug);
  }
  return { fonts, category_slugs };
}

export function photoNeedsRescan(params: {
  fonts: (string | null)[];
  categories: string[];
  craftSlugs: string[];
}): boolean {
  if (params.fonts.some(f => !f)) return true;
  if (params.categories.length === 0) return true;
  if (params.categories.length >= MAX_CATEGORY_SLUGS) return false;
  return !params.categories.some(slug => params.craftSlugs.includes(slug));
}
