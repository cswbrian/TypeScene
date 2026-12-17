# Attribute Rescan and Batch Collect Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Backfill missing font types and categories on already-published photos, and add a founder CLI that AI-identifies a local photo folder into review sidecars before publishing through the existing collect API.

**Architecture:** CLIs call the running Worker: vision through `POST /api/collect/characters` (which uses `detectCharacters()` / `fromVision()`), publish through `POST /api/collect`. Shared Node helpers reuse `photoMetadata()`, `initialSuggestions()`, and `pixels()`. Add a founder-only attribute write path that fills empty `font_type_slug` / `photo_categories` without rewriting boxes, labels, or crops. OpenRouter keys and D1/R2 stay on the app. Run local Miniflare first, then production.

**Tech Stack:** Existing vinext Worker, D1, R2, OpenRouter vision, Node `node:test`, `sharp` for CLI image encode.

---

## Locked Decisions

| Decision | Choice |
| --- | --- |
| Rescan behaviour | Fill missing fonts/categories only. Keep existing boxes, labels, crops, city, licence, GPS. |
| Match rule | Same Han `label` and bbox IoU ≥ 0.4. Unmatched occurrences stay unchanged. |
| Low-confidence photo | If fewer than half of existing occurrences match a vision box, skip the photo and log it. |
| Category merge | Union new slugs into `photo_categories`. Never delete a tag already on the photo. Cap 4, same as publish. |
| Font write | Set `font_type_slug` only when the current value is null/empty and vision returned a valid slug. |
| Batch publish | Identify first, write `<name>.typescene.json`, publish only on `--publish` after review. |
| Target order | Local Miniflare, then production. |
| Auth | Founder/admin only. Localhost without Google OAuth already acts as `founder`. Production uses `__Host-session` cookie plus `Origin`. |
| Quota | Calls go through `POST /api/collect/characters`. Founder/admin stay exempt from the 30/day cap. |
| Out of scope | UI rescan button, replacing boxes/crops, auto-publish, reviving `tools/ocr-pipeline`, community-user batch upload. |

## Current Gap

`VISION_PROMPT` in `apps/web/lib/vision.ts` already asks for per-character `font_type` and photo `category_slugs`. `/collect` saves those on new uploads.

Photos published before migration `0005_fonts_and_categories.sql` keep empty `glyph_occurrences.font_type_slug`. Old single categories were remapped to context tags; craft tags (`neon`, `lightbox-acrylic`, `carved-3d`, `hand-painted`) were never collected.

`/collect?edit=` loads saved boxes and skips auto-AI. **AI 重新辨識** appears only when the tray is empty, and a rerun appends boxes. `PATCH /api/photos/:id` re-uploads original, thumb, and every crop, so it is the wrong write path for a label fill.

Local D1 at plan time: photos `272ce575df07c516` and `19db0796f6f50526` have no fonts; `6ab52f49cc2637ec` already has `kaishu`. Live `/fonts` showed 楷書 5 and every other style 0; craft categories were all 0.

## File Map

| File | Responsibility |
| --- | --- |
| Create `apps/web/lib/rescan.ts` | IoU, occurrence↔vision matching, fill-missing merge, skip-low-match |
| Create `apps/web/lib/rescan.test.ts` | Unit tests for matching and merge |
| Create `apps/web/lib/attributes.ts` | D1 fill-missing writes, stats refresh, cache purge |
| Create `apps/web/app/api/admin/rescan/route.ts` | Founder GET: published photos plus occurrences (with ids) and current categories |
| Create `apps/web/app/api/photos/[id]/attributes/route.ts` | Founder PATCH: apply fill-missing fonts/categories |
| Create `apps/web/scripts/http.ts` | Shared CLI fetch helper: origin, optional session cookie |
| Create `apps/web/scripts/image.ts` | Decode/convert, JPEG resize caps, PNG crops via `sharp` |
| Create `apps/web/scripts/rescan-attributes.ts` | Rescan CLI: list → vision → match → dry-run JSON or PATCH |
| Create `apps/web/scripts/batch-collect.ts` | Batch CLI: `--identify` sidecars, `--publish` reviewed sidecars |
| Runtime `apps/web/scripts/rescan-out/` | Dry-run JSON output (gitignored) |
| Modify `apps/web/package.json` | Add `sharp`, `rescan` and `batch-collect` scripts; include `lib/*.test.ts` already covers new tests |
| Modify `.gitignore` | Ignore `apps/web/scripts/rescan-out/` and `*.typescene.json` |
| Modify `README.md` and `apps/web/README.md` | Document the two founder CLIs |
| Modify `docs/architecture.md` | One paragraph: attribute backfill + batch collect reuse the collect APIs |

No new D1 migration. Schema already has `font_type_slug`, `photo_categories`, `font_stats`, `category_stats`.

---

### Task 1: Matching and fill-missing merge

**Files:**
- Create: `apps/web/lib/rescan.ts`
- Create: `apps/web/lib/rescan.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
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

test("pixelBoxToNorm maps stored pixel boxes onto 0-1000", () => {
  assert.deepEqual(pixelBoxToNorm([10, 20, 30, 40], 100, 200), { x: 100, y: 100, w: 300, h: 200 });
});

test("photoNeedsRescan is true for missing fonts, empty categories, or no craft tag", () => {
  const craft = ["neon", "lightbox-acrylic", "carved-3d", "hand-painted"];
  assert.equal(photoNeedsRescan({ fonts: ["kaishu", null], categories: ["shop-signs", "neon"], craftSlugs: craft }), true);
  assert.equal(photoNeedsRescan({ fonts: ["kaishu"], categories: [], craftSlugs: craft }), true);
  assert.equal(photoNeedsRescan({ fonts: ["kaishu"], categories: ["shop-signs"], craftSlugs: craft }), true);
  assert.equal(photoNeedsRescan({ fonts: ["kaishu"], categories: ["shop-signs", "neon"], craftSlugs: craft }), false);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/web && pnpm run test`

Expected: FAIL, `Cannot find module './rescan.ts'` or equivalent.

- [ ] **Step 3: Write minimal implementation**

`apps/web/lib/rescan.ts`:

```ts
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
```

Also export:

```ts
export function photoNeedsRescan(params: {
  fonts: (string | null)[];
  categories: string[];
  craftSlugs: string[];
}): boolean {
  if (params.fonts.some(f => !f)) return true;
  if (params.categories.length === 0) return true;
  return !params.categories.some(slug => params.craftSlugs.includes(slug));
}
```

Craft slugs at runtime come from `categories.group_kind = 'craft'`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/web && pnpm run test`

Expected: PASS, including the new `rescan.test.ts` cases.

- [ ] **Step 5: Typecheck**

Run: `cd apps/web && pnpm exec tsc --noEmit`

Expected: no errors from `lib/rescan.ts`.

---

### Task 2: Attribute-only D1 write

**Files:**
- Create: `apps/web/lib/attributes.ts`
- Modify: `apps/web/lib/stats.ts` (reuse `buildStatsSyncStatements` as-is)
- Modify: `apps/web/lib/cache.ts` (reuse `purgePublicPaths` as-is)

- [ ] **Step 1: Implement `updatePhotoAttributes`**

`updatePhotoAttributes(photoId, input, env)` must:

1. Load the published photo. 404 if missing or `status = 'rejected'`.
2. Load occurrences (`id`, `font_type_slug`, `label`) and current `photo_categories` slugs.
3. Ignore any requested font whose occurrence id is not on this photo.
4. `UPDATE glyph_occurrences SET font_type_slug = ? WHERE id = ? AND photo_id = ? AND (font_type_slug IS NULL OR font_type_slug = '')`.
5. Resolve category slugs against `categories`. Reject unknown slugs with 400.
6. Insert missing `photo_categories` rows. Do not `DELETE FROM photo_categories`.
7. If `photos.category_id` is null and at least one category remains, set `photos.category_id` to the lowest `sort_order` slug.
8. Run `buildStatsSyncStatements` for touched font slugs and category ids.
9. `purgePublicPaths` for `/photos/${photoId}`, `/fonts`, `/fonts/${slug}`, `/categories`, `/categories/${slug}`, `/`.

Return JSON:

```json
{
  "id": "272ce575df07c516",
  "fonts_updated": 3,
  "categories": ["shop-signs", "neon"]
}
```

Do not touch `r2_original_key`, `r2_thumb_key`, occurrence bboxes, labels, or crop keys.

- [ ] **Step 2: Keep the write founder-only at the route layer**

The helper itself takes `DB` + photo id. Auth stays in the route, matching `publish.ts` vs `app/api/photos/[id]/route.ts`.

---

### Task 3: Founder rescan APIs

**Files:**
- Create: `apps/web/app/api/admin/rescan/route.ts`
- Create: `apps/web/app/api/photos/[id]/attributes/route.ts`

- [ ] **Step 1: `GET /api/admin/rescan`**

Auth: `requireAdmin`. No Origin check on GET, same as `GET /api/photos/:id`.

Query: `?all=1` returns every published photo. Default returns photos where `photoNeedsRescan` is true.

Response:

```json
{
  "photos": [
    {
      "id": "272ce575df07c516",
      "width": 2400,
      "height": 1800,
      "original_url": "/api/media/photos/272ce575df07c516/original.jpg",
      "category_slugs": [],
      "occurrences": [
        {
          "id": 1,
          "label": "連",
          "bbox": [10, 20, 30, 40],
          "font_type": null
        }
      ]
    }
  ]
}
```

`original_url` must use `buildMediaUrl(r2_original_key, env.MEDIA_BASE_URL)` so production can fetch `https://media.typescene.monsoonclub.co/...`. If the URL is relative (`/api/media/...` in local dev), the CLI prefixes `--origin`.

`GET /api/photos/:id` currently omits occurrence ids, so rescan cannot reuse that payload.

- [ ] **Step 2: `PATCH /api/photos/:id/attributes`**

Guards, in order:

1. `isAllowedOrigin`
2. photo id `/^[0-9a-f]{16}$/`
3. `requireAdmin`
4. `Content-Type: application/json`
5. body:

```json
{
  "fonts": [{ "id": 1, "font_type": "kaishu" }],
  "category_slugs": ["shop-signs", "neon"]
}
```

Validate each `font_type` with `isFontTypeSlug`. Pass the body to `updatePhotoAttributes`. The helper still fill-misses on the server so a stale CLI cannot overwrite a font the owner set in `/collect`.

- [ ] **Step 3: Manual local check after `pnpm run dev`**

```bash
curl -s http://localhost:5173/api/admin/rescan | head
```

Expected on local dev without Google OAuth: JSON with the photos that still miss fonts or craft tags. Unauthenticated production request: `401`.

---

### Task 4: CLI HTTP and image helpers

**Files:**
- Create: `apps/web/scripts/http.ts`
- Create: `apps/web/scripts/image.ts`
- Modify: `apps/web/package.json`

- [ ] **Step 1: Add `sharp`**

Run: `cd apps/web && pnpm add sharp`

`sharp` is already in `pnpm-lock.yaml` as a transitive dependency. Pin it as a direct dependency of `apps/web` for the scripts.

- [ ] **Step 2: Shared fetch helper**

```ts
export function appHeaders(origin: string, cookie?: string): HeadersInit {
  return {
    Origin: origin,
    ...(cookie ? { Cookie: cookie } : {}),
  };
}

export async function postVision(origin: string, jpeg: Uint8Array, cookie?: string) {
  const response = await fetch(`${origin}/api/collect/characters`, {
    method: "POST",
    headers: { ...appHeaders(origin, cookie), "Content-Type": "image/jpeg" },
    body: jpeg,
  });
  if (!response.ok) throw new Error(`vision ${response.status}`);
  return response.json() as Promise<{
    boxes: { text: string; x: number; y: number; w: number; h: number; font_type?: string; group?: string; weight?: number }[];
    category_slugs: string[];
  }>;
}
```

Cookie sources:

- `--cookie '__Host-session=...'` 
- or env `TYPESCENE_SESSION`

Localhost with empty `GOOGLE_CLIENT_ID` needs no cookie.

- [ ] **Step 3: Image helper**

Caps copied from `/collect`:

| Asset | Rule |
| --- | --- |
| Vision JPEG | longest edge ≤ 1920, `image/jpeg`, ≤ 5_000_000 bytes (`MAX_VISION_IMAGE_BYTES`) |
| Published original | longest edge ≤ 2400 (`MAX_ORIGINAL_EDGE`), JPEG, ≤ 10 MB |
| Thumb | longest edge ≤ 800, JPEG, ≤ 1 MB |
| Crop | longest edge ≤ 800, PNG, ≤ 2 MB, aspect matches bbox |

Functions:

- `readPhoto(path)` — JPEG/PNG/WebP via `sharp`. `.heic` / `.HEIC`: `sips -s format jpeg` to a temp file on macOS, then `sharp`. Any other extension: skip with a sidecar error.
- `visionJpeg(input)`
- `exportOriginal(input)` returns `{ jpeg, width, height }`
- `exportThumb(originalJpeg)`
- `exportCrop(input, bboxPixels)` from the native decoded image, matching `/collect` which slices crops from the native photo.

EXIF: pass the original file bytes to `photoMetadata()` **before** re-encoding, because canvas/sharp output drops camera tags.

---

### Task 5: Rescan CLI

**Files:**
- Create: `apps/web/scripts/rescan-attributes.ts`
- Modify: `apps/web/package.json`
- Modify: `.gitignore`

- [ ] **Step 1: Add scripts**

```json
"rescan": "NODE_OPTIONS=--experimental-strip-types node scripts/rescan-attributes.ts",
"batch-collect": "NODE_OPTIONS=--experimental-strip-types node scripts/batch-collect.ts"
```

- [ ] **Step 2: Implement `rescan-attributes.ts`**

```bash
cd apps/web
pnpm run rescan -- --origin http://localhost:5173 --dry-run
pnpm run rescan -- --origin http://localhost:5173
pnpm run rescan -- --origin https://typescene.monsoonclub.co --cookie "$TYPESCENE_SESSION" --dry-run
```

Flags:

| Flag | Default | Meaning |
| --- | --- | --- |
| `--origin` | `http://localhost:5173` | Worker origin |
| `--cookie` | env `TYPESCENE_SESSION` | Session cookie header value |
| `--dry-run` | off | Write JSON, do not PATCH |
| `--all` | off | Rescan every published photo; writes still fill-missing only |
| `--photo` | none | Limit to one photo id |

Per photo:

1. `GET /api/admin/rescan`
2. Fetch `original_url`. If the body is not JPEG or is > 5 MB, run `visionJpeg`.
3. `POST /api/collect/characters`
4. `matchOccurrences` + `mergeAttributes`
5. If `skip`, write `{ id, skip: true, matchRatio }` and continue
6. Dry-run: write `scripts/rescan-out/<id>.json`
7. Apply: `PATCH /api/photos/:id/attributes`

Dry-run JSON shape:

```json
{
  "id": "272ce575df07c516",
  "matchRatio": 1,
  "skip": false,
  "fonts": [{ "id": 1, "font_type": "kaishu" }],
  "category_slugs": ["shop-signs", "neon"],
  "unmatchedOccurrenceIds": []
}
```

Serial, one photo at a time. Stop the run on `401` / `403`. On `429` or `502`, log and continue.

- [ ] **Step 3: Gitignore dry-run output**

Add to `.gitignore`:

```
apps/web/scripts/rescan-out/
```

---

### Task 6: Local rescan dry-run, then apply

**Files:** none beyond Task 5 output

- [ ] **Step 1: Start local app**

```bash
cd apps/web
pnpm run db:migrate:local
pnpm run dev
```

Expected: `http://localhost:5173/api/health` returns `{"ok":true,...}`. `.dev.vars` has `OPENROUTER_API_KEY`.

- [ ] **Step 2: Dry-run**

```bash
cd apps/web
pnpm run rescan -- --origin http://localhost:5173 --dry-run
```

Expected: JSON files for `272ce575df07c516` and `19db0796f6f50526`. `6ab52f49cc2637ec` appears only if it still lacks a craft tag and `--all` is off under the craft-missing rule. Inspect fonts/categories by eye against the photos.

- [ ] **Step 3: Apply**

```bash
cd apps/web
pnpm run rescan -- --origin http://localhost:5173
```

- [ ] **Step 4: Verify local D1**

```bash
# from repo root, adjust sqlite path if Miniflare rotated the file
sqlite3 apps/web/.cloudflare/state/v3/d1/miniflare-D1DatabaseObject/*.sqlite \
  "SELECT photo_id, label, font_type_slug FROM glyph_occurrences ORDER BY photo_id, id;"
```

Expected: previously null fonts filled where the dry-run matched; labels unchanged; `6ab52f49cc2637ec` still `kaishu`. `/fonts` and `/categories` on localhost show the new counts. Photo pages still show the same crops.

---

### Task 7: Batch identify sidecars

**Files:**
- Create: `apps/web/scripts/batch-collect.ts`
- Modify: `.gitignore`

- [ ] **Step 1: Sidecar schema**

For `folder/sign.jpg`, write `folder/sign.jpg.typescene.json`:

```json
{
  "source": "sign.jpg",
  "status": "identified",
  "licence_slug": "cc-by-nc-4.0",
  "city": "香港",
  "city_key": "HK",
  "country": "HK",
  "date_photographed": "2024-03-01",
  "latitude": 22.3,
  "longitude": 114.2,
  "camera": { "make": "Apple", "model": "iPhone" },
  "category_slugs": ["shop-signs", "neon"],
  "occurrences": [
    {
      "selected": true,
      "label": "茶",
      "ocr_raw_char": "茶",
      "font_type": "kaishu",
      "bbox": [100, 80, 120, 120],
      "cluster_id": 0,
      "cluster_label": "茶餐廳",
      "box_source": "vision"
    }
  ],
  "photo_id": null,
  "error": null
}
```

`bbox` is pixels in the exported original (≤ 2400 edge), same space `publish()` validates.

Reviewer edits: set `selected` false, fix `label`, change `font_type` / `category_slugs` / `licence_slug` / city. `--publish` reads the sidecar; it does not call vision again.

- [ ] **Step 2: `--identify`**

```bash
cd apps/web
pnpm run batch-collect -- --identify --dir "$HOME/Photos/TypeScene" --origin http://localhost:5173
```

Walk the directory non-recursively unless `--recursive` is passed. For each image:

1. If sidecar `status` is `published` or `duplicate`, skip.
2. `photoMetadata(bytes)` for city/date/GPS/camera.
3. Vision JPEG → `POST /api/collect/characters`.
4. Map boxes with `initialSuggestions()`. `selected` follows that helper. Drop boxes with empty `text`. Cap 40, same as publish.
5. Convert 0–1000 boxes to pixels with `pixels()` from `app/collect/boxes.ts` against the exported original size.
6. `cluster_id` = index of unique `group` values, same as `/collect` save.
7. Default licence `cc-by-nc-4.0`, override with `--licence`.
8. Write sidecar `status: "identified"`. Zero selected Han boxes → `status: "skipped"`.

Do not upload during `--identify`.

- [ ] **Step 3: Gitignore sidecars if they live in the repo**

Add `*.typescene.json` to `.gitignore`. Local photo folders outside the repo do not need this.

---

### Task 8: Batch publish from sidecars

**Files:**
- Modify: `apps/web/scripts/batch-collect.ts`

- [ ] **Step 1: `--publish`**

```bash
cd apps/web
pnpm run batch-collect -- --publish --dir "$HOME/Photos/TypeScene" --origin http://localhost:5173
```

For each sidecar with `status: "identified"`:

1. Require 1–40 selected occurrences, each label matching `/^\p{Script=Han}\p{Variation_Selector}?$/u`.
2. Build `FormData` with the same field names as `/collect` save:
   - `original`, `thumb`, `crop` (one PNG per selected occurrence, in sidecar order)
   - `occurrences` JSON
   - repeated `category_slug`
   - `licence_slug`, `city`, `city_key`, `country`, `date_photographed`, `lat`, `lng`, `metadata_json`
3. `POST /api/collect` with Origin and optional cookie.
4. `201` → `status: "published"`, store `photo_id`.
5. `409` → `status: "duplicate"`, store returned `id`.
6. `400` / `413` / `429` → `status: "error"`, store response text. Continue with the next file.

`--publish` never calls vision. Re-running `--publish` skips `published` and `duplicate`.

- [ ] **Step 2: Local smoke with one photo**

Identify one file, open the sidecar, confirm boxes, publish, open `/photos/<id>`. Confirm glyphs, font tags, and categories.

---

### Task 9: Production rescan and batch upload

**Files:** none

Production deploy of Tasks 2–3 must land before these commands. Do not point localhost at production D1/R2.

- [ ] **Step 1: Copy founder session cookie** after Google login on `https://typescene.monsoonclub.co`.

- [ ] **Step 2: Production dry-run**

```bash
cd apps/web
TYPESCENE_SESSION='__Host-session=...' \
pnpm run rescan -- --origin https://typescene.monsoonclub.co --all --dry-run
```

`--all` on the first production pass because craft tags were never collected. Writes still fill-missing only.

- [ ] **Step 3: Production apply** after reviewing `scripts/rescan-out/`.

```bash
TYPESCENE_SESSION='__Host-session=...' \
pnpm run rescan -- --origin https://typescene.monsoonclub.co --all
```

- [ ] **Step 4: Verify live pages**

- https://typescene.monsoonclub.co/fonts
- https://typescene.monsoonclub.co/categories
- one existing `/photos/<id>` still shows the same crops and labels

Anonymous HTML may lag up to the 5-minute public cache TTL except for purged paths.

- [ ] **Step 5: Production batch**

Identify against the local Worker, review sidecars, then publish to production. Vision during `--identify` can use either origin; `--publish` talks to the origin that should receive the photos:

```bash
TYPESCENE_SESSION='__Host-session=...' \
pnpm run batch-collect -- --publish --dir "$HOME/Photos/TypeScene" \
  --origin https://typescene.monsoonclub.co
```

Founder upload bypasses the 20/day upload cap.

---

### Task 10: Docs and regression checks

**Files:**
- Modify: `README.md`
- Modify: `apps/web/README.md`
- Modify: `docs/architecture.md`

- [ ] **Step 1: Document the CLIs** in both READMEs with the local dry-run / identify / publish commands.

- [ ] **Step 2: Architecture note** that attribute backfill uses `PATCH /api/photos/:id/attributes` and does not rewrite R2 objects.

- [ ] **Step 3: Run**

```bash
cd apps/web
pnpm run test
pnpm exec tsc --noEmit
```

Expected: all tests pass, including `lib/rescan.test.ts`.

---

## Verification Checklist

- [ ] Existing glyph labels, bboxes, and crop URLs unchanged after rescan
- [ ] Fonts already set by a later upload stay unchanged
- [ ] Existing category tags stay; craft tags can be added up to 4 total
- [ ] Dry-run writes JSON and does not PATCH
- [ ] `--identify` writes sidecars and does not create `photos` rows
- [ ] `--publish` creates the same rows `/collect` would create
- [ ] Duplicate original returns 409 and sidecar `duplicate`
- [ ] Local run completed before any production command

## Risks

- One OpenRouter call per rescanned photo and per newly identified file.
- Weak vision matches leave some glyphs without a font; those stay empty.
- Auto-selected batch boxes can still be wrong; `--publish` waits on sidecar review.
- Production D1 was not queried while writing this plan; live `/fonts` and craft category counts were the evidence of the gap.
- HEIC conversion depends on macOS `sips`.
