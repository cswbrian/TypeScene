# TypeScene Architecture

Concise reference for how TypeScene runs locally and how it is designed to run on Cloudflare at minimal (target \$0/month) cost.

## 1. Stack

| Layer | Technology | Notes |
| --- | --- | --- |
| Frontend & SSR | Next.js App Router via [vinext](https://github.com/cloudflare/vinext) | React 19 + Tailwind CSS v4 |
| Runtime | Cloudflare Workers (`@cloudflare/vite-plugin`) | Simulated locally via Miniflare in `vite dev` |
| Database | Cloudflare D1 (`DB`) | SQLite migrations in [`packages/db/migrations/`](../packages/db/migrations/) |
| Object Storage | Cloudflare R2 (`IMAGES`) | Originals, thumbnails, and character crops (`photos/<sha256>/...`) |
| Vision AI | OpenRouter Gemini Flash, one retry | Qwen VL boxes often miss the characters, so a failed Gemini call retries Gemini and then returns 502 |

## 2. Public Routes & Caching Strategy

- **`/` (圖庫):** Deterministic Server Component rendering unique published characters with a single-character search redirect to `/glyphs/[char]`. Random visual ordering happens client-side in [`CharacterWall`](../apps/web/app/character-wall.tsx) so SSR HTML stays cacheable with zero hydration mismatches.
- **`/glyphs/[char]`:** Displays all cropped specimens of a character (sorted newest first), linking each specimen to its source photo.
- **`/photos/[id]`:** Displays the original photograph, location (plus OpenStreetMap embed when coordinates exist), licence, extracted characters, and raw text.
- **Stateless public header:** Public pages never read session cookies so HTML can be cached safely via `caches.default` (Phase 0 remote / Phase 1+).
- **Immutable media URLs:** Every R2 object key is content-addressed (`photos/<sha256>/...`) and write-once. [`buildMediaUrl`](../apps/web/lib/media.ts) defaults to `/api/media/*` (`Cache-Control: public, max-age=31536000, immutable`) and switches to an R2 public custom domain (`https://media.typescene.monsoonclub.co`) when `MEDIA_BASE_URL` is configured—bypassing the Worker completely for image traffic.

## 3. Collection & Upload Flow (`/collect`)

1. Contributor selects a photo in the browser; EXIF metadata (date, GPS → city match) is parsed client-side via `exifr`, `country-coder`, and `city-timezones`.
2. A resized preview (≤ 1920 px JPEG) is sent to the vision endpoint to suggest per-character bounding boxes (`box_2d`, 0–1000 coordinates) and category.
3. Contributor reviews, adjusts, or draws character boxes manually, confirms metadata and licence, and submits multipart form data to `POST /api/collect`.
4. [`publish`](../apps/web/lib/publish.ts) validates image headers, bounding boxes, and Han character labels, hashes the original JPEG (`SHA-256` prefix) for idempotent duplicate protection (`409`), uploads objects to R2 with rollback on failure, and writes `photos`, `glyphs`, and `glyph_occurrences` in a single D1 batch.

Founder attribute backfill (`pnpm run rescan`) uses `PATCH /api/photos/:id/attributes` to fill missing fonts and categories and does not rewrite R2 objects. Batch collect (`pnpm run batch-collect`) reuses production `POST /api/collect/characters` and `POST /api/collect` with the founder session cookie, stores uploads as `draft`, prints `/collect?edit=<id>` for review, and moves uploaded files to `done/`. Save keeps the draft hidden; Publish sets `published`. Plan: [`2026-12-17-attribute-rescan-and-batch-collect.md`](superpowers/plans/2026-12-17-attribute-rescan-and-batch-collect.md).

## 4. Roadmap to Production

Active work is tracked in [`docs/superpowers/plans/2026-12-17-deployment-and-community-auth.md`](superpowers/plans/2026-12-17-deployment-and-community-auth.md):

- **Phase 0:** Local cleanup (complete) + Cloudflare D1/R2 provisioning & Worker edge HTML caching.
- **Phase 1:** Minimal Google OIDC login (`oauth_accounts` + hashed D1 `sessions`).
- **Phase 2:** Protected Worker AI route (`POST /api/collect/characters`) with 30/day per-user quota (`ai_usage`) and spend-capped OpenRouter key.
- **Phase 3:** Community uploads (immediate publish, client resize caps, GPS opt-out, camera EXIF `metadata_json`, derived `country`).
- **Phase 4:** Minimal `/admin` post-publish unpublish (sets `status = 'rejected'` + deletes all R2 keys) and user suspension.
- **Phase 5:** Custom domain (`typescene.monsoonclub.co`), R2 media domain (`media.typescene.monsoonclub.co`), and bilingual (`zh-Hant` / `en`) UI.
