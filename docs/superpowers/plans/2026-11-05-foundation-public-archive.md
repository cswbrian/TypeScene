---
name: Foundation Public Archive
overview: "Build Plan 1 of TypeScene: after a minimal monorepo skeleton, prioritize a standalone OCR/extract pipeline whose manifest aligns with the future D1 schema and supports optional LLM enrichment; then provision Cloudflare (D1/R2), import, and the public archive app."
todos:
  - id: monorepo-skeleton
    content: Init git monorepo skeleton (dirs, README, shared manifest schema) — no Cloudflare app yet
    status: completed
  - id: ocr-pipeline
    content: Build standalone Python OCR/extract/crop pipeline with schema-aligned manifest + metadata capture
    status: completed
  - id: llm-enrichment-hooks
    content: Add optional LLM enrichment stage interface (category/description/location + second-pass check); core path remains OCR-only
    status: completed
  - id: openrouter-vlm
    content: OpenRouter vision focus (Gemini Flash default) + Qwen VL bench against expected.yaml; suggestions only
    status: completed
  - id: cf-infra-schema
    content: Create vinext app, D1/R2 bindings, observability, and D1 migration matching the manifest contract
    status: completed
  - id: import-tool
    content: Build manifest → R2 + D1 idempotent importer
    status: completed
  - id: public-pages
    content: Homepage gallery, explore filters, photo detail, glyph detail
    status: completed
  - id: seed-dry-run
    content: Process sample photos end-to-end and document operator workflow
    status: completed
isProject: false
---

# TypeScene Plan 1: OCR-First Foundation + Public Archive

> Implements Phase 1 “Founding Archive” public experience from [spec.md](spec.md). Auth, upload UI, moderation UI, bookmarks, and collections are **out of scope** (later plans).

**Goal:** Ship a browsable, searchable Traditional-Chinese-first typography archive, populated by a local OCR/extract/import pipeline that can later power contributor uploads.

**Build order (locked):** monorepo skeleton → **standalone OCR pipeline** (schema-aligned, integration-ready) → Cloudflare D1/R2 + app → import → public pages. Do **not** build the vinext app, D1/R2 bindings, or observability before the OCR pipeline is working and tested.

**Architecture:** Monorepo with (1) a standalone Python OCR package that writes a stable, schema-aligned manifest + image artifacts; (2) later, a Next.js app on Cloudflare Workers via **vinext**, using **D1** + **R2**, consuming that same manifest via an importer.

**Tech stack (locked defaults):**
- Local pipeline: Python 3.11+, PaddleOCR, Pillow; optional LLM client only behind an enrich stage
- Shared contract: JSON Schema for `manifest.json` mirroring future D1 fields
- App (after pipeline): Next.js (App Router) + vinext → Cloudflare Workers
- DB / images (after pipeline): Cloudflare D1 + R2
- Working brand: 字景 / TypeScene

---

## Scope

**In**
- Minimal monorepo skeleton + shared manifest/schema contract
- Standalone `tools/ocr-pipeline/` (detect → extract → crop → manifest) ready for future Worker/async integration
- Human + EXIF/sidecar metadata capture in the manifest
- Optional LLM enrichment hooks (not required to run core extract)
- Then: Cloudflare project, D1/R2, observability, migrations matching the manifest
- Public pages: homepage gallery, photo detail, glyph detail, text search, category + location filters
- Seed import CLI: manifest → R2 + D1
- Responsive museum/editorial UI

**Out**
- Registration/login, upload/review UI, admin moderation UI
- Map, visual similarity, public API
- Real-time OCR inside Workers
- Bookmarks / collections
- Auto-publishing from vision/OCR without human include (paid OpenRouter calls are OK for seed identify/bench)

---

## System shape

```mermaid
flowchart TB
  subgraph phaseA [Phase A - local first]
    Photos[Raw photos plus sidecars]
    OCR[ocr-pipeline core extract]
    Manifest[manifest.json plus crops]
    Enrich[optional LLM enrich]
    Photos --> OCR --> Manifest
    Manifest -.->|optional| Enrich
    Enrich -.-> Manifest
  end
  subgraph phaseB [Phase B - after pipeline]
    Import[import CLI]
    R2[R2 images]
    D1[D1 metadata]
    App[vinext Next.js Worker]
    Import --> R2
    Import --> D1
    App --> D1
    App --> R2
  end
  Manifest --> Import
```

**Content model:**
- `photos` 1 → N `glyph_occurrences`
- `glyphs` 1 → N `glyph_occurrences` (unique character + optional search alias)
- Preserve original recognised character; do **not** auto-convert Simplified → Traditional
- Keep `ocr_*` / `suggested_*` / human-approved fields separate forever

---

## Repo layout (greenfield)

```
TypeScene/
  packages/schema/          # manifest JSON Schema + field map to future D1 (shared contract)
  tools/ocr-pipeline/       # standalone Python package (built first)
  tools/import/             # created in Phase B
  apps/web/                 # created in Phase B (vinext)
  packages/db/              # D1 migrations in Phase B, aligned to packages/schema
  docs/
  spec.md
  README.md
```

---

## 1. Monorepo skeleton only

- Init git repo, root README pointing at [spec.md](spec.md), workspace dirs as above.
- Add `packages/schema/manifest.schema.json` and a short `FIELD_MAP.md` documenting how each manifest field maps to future D1 tables/columns (from spec §11).
- Do **not** scaffold vinext, Wrangler resources, or observability yet.

---

## 2. Shared manifest contract (schema-aligned, integration-ready)

Define the normative `manifest.json` **before** writing OCR code. It is the integration surface for seed import today and for a future upload/async job later.

**Output layout**
```
out/batch-001/
  manifest.json
  originals/<photo_id>.jpg
  thumbs/<photo_id>.jpg
  crops/<photo_id>_<n>.png
```

**Per-photo record (aligns with future `photos` + related tables)**

| Manifest field | Future D1 target | Source in Plan 1 |
|---|---|---|
| `photo_id` | `photos.id` | content hash or UUID |
| `source_path` | (local only) | input file |
| `width` / `height` | optional meta | Pillow |
| `extracted_text_raw` | OCR store / corrections trail | PaddleOCR |
| `occurrences[]` | `glyph_occurrences` | OCR boxes + crops |
| `metadata.country` / `city` / `lat` / `lng` | `photos.*` | sidecar YAML/JSON or EXIF GPS; human-editable |
| `metadata.date_photographed` | `photos.date_photographed` | EXIF or sidecar |
| `metadata.category_slug` | `photos.category_id` | sidecar or later LLM suggestion |
| `metadata.description` | `photos.description` | sidecar or later LLM suggestion |
| `metadata.licence_slug` | `photos.licence_id` | sidecar (required for seed) |
| `suggestions.category_slug` | review UI later | optional LLM enrich only |
| `suggestions.description` | review UI later | optional LLM enrich only |
| `suggestions.location` | review UI later | optional LLM enrich only |
| `suggestions.char_checks[]` | OCR review later | optional LLM second-pass |
| `corrections` | `corrections` table later | empty at generation |
| `status` | `photos.status` | pipeline writes `draft`; import may promote to `published` |

**Per-occurrence / candidate record** (see §3a — trial-driven review model)

| Manifest field | Future D1 target |
|---|---|
| `ocr_raw_char` | immutable raw guess |
| `label` / `corrected_char` | human-edited character used when included (nullable until review) |
| `search_alias` | `glyphs.search_alias` (nullable; never auto-filled by conversion) |
| `bbox` `[x,y,w,h]` | `bbox_*` in original pixel space |
| `confidence` | `ocr_confidence` |
| `crop_file` | maps to `r2_crop_key` at import |
| `recognition_status` | `raw` at extract; review → `corrected` / `approved` / rejected via include |
| `suggested_include` | heuristic only (bool) |
| `include` | human decision; **import publishes only `include: true`** |
| `focus_rank` | from **cluster** score: `primary` / `secondary` / `noise` |
| `cluster_id` / `cluster_label` | spatial cluster + RTL/vertical composed name |

**Integration readiness rules**
- No Cloudflare imports inside `tools/ocr-pipeline`
- Library API: `process_image(path) -> PhotoRecord`, `process_batch(input, output) -> Manifest`
- Same `manifest.json` is the only handoff to `tools/import` and to any future queue consumer
- Version the manifest (`schema_version: "1.0.0"`; bump when candidate-review fields land)

---

## 3a. Trial lessons → OCR / crop / label / review flow

Lessons from multi-photo seed (香港美專 / 增龍會館 / 聯英行 stone façade):

- **Largest pixel area ≠ archive hero** (poster copy can out-size permanent shop letters).
- Rank **clusters**, not lone glyphs. No LLM required at this stage.
- **增龍會館** → primary cluster `增龍會館`; secondary `增進同人福`.
- **聯英行** → primary should be **large stone** 行/英/聯 (RTL → 聯英行), not poster logo; needs upper-band OCR recall when full-frame misses façade CJK.
- Keep low-conf candidates as dismissible `noise` (`include=false`).

### Target interactive flow (local seed now; live upload UI later)

```mermaid
flowchart LR
  photo[Photo]
  ocr[Full frame plus upper band OCR]
  candidates[Han word-box candidates]
  cluster[Spatial clusters]
  rank[Tier plus dominant auto-include]
  review[Human include and label]
  publish[Import included only]
  photo --> ocr --> candidates --> cluster --> rank --> review --> publish
```

1. **Detect** — Paddle word/char boxes full-frame + **upper-band second pass** (autocontrast); merge by IoU.
2. **Candidate-ise** — single-Han units only (no equal-width fake slices).
3. **Cluster + rank** — proximity/height clustering; score = median area × conf × mild upper bias; primary / secondary / noise; auto-include primary only if dominant (≥1.6× next).
4. **Reading order** — `cluster_label` uses RTL for short horizontal shop boards, top-to-bottom for vertical strips.
5. **Human review** — `ocr-pipeline review --photo …`; `set-include` / `set-label`.
6. **Publish** — `include: true` only.

### Pipeline hardening (implemented)

| Fix | Why |
|---|---|
| Cluster ranking + dominant gate | Poster vs façade; couplet vs main name |
| Upper-band second pass | Stone façade CJK recall (聯英行) |
| Word boxes; no naïve split | Stops fake glyphs from mixed lines |
| Low-conf kept as noise | Dismissible, not deleted |
| Per-photo review + global idx | Local CLI ready for future web UI |
| LLM | Deferred — suggestions only later |

### Seed operator path

```bash
ocr-pipeline process --input data/inbox --output data/out/batch-003
ocr-pipeline review --manifest data/out/batch-003/manifest.json --photo 聯英行_filename
ocr-pipeline set-include --manifest … --index N --value true
ocr-pipeline set-label --manifest … --index N --label 樓
```

---

## 3. Standalone OCR pipeline (`tools/ocr-pipeline`) — core path

**CLI**
```bash
ocr-pipeline process --input ./inbox --output ./out/batch-001
ocr-pipeline process --input one.jpg --output ./out/single --sidecar ./one.yaml
```

**Modules**
- `detect.py` — PaddleOCR + word boxes
- `extract.py` — single-Han candidates
- `cluster.py` / `rank.py` / `order.py` / `merge.py` — cluster rank, RTL labels, upper-band merge
- `crop.py` / `metadata.py` / `manifest.py` / `review.py` / `cli.py`
- `enrich/` — optional LLM stage later (`none` only now)

**Sidecar example** (human metadata capture without the web app)
```yaml
country: Hong Kong
city: Sham Shui Po
category_slug: shop-signs
licence_slug: cc-by-4.0
description: Neon shopfront on Ki Lung Street
```

**Tests:** mocked OCR → valid schema; bbox in bounds; crop files exist; sidecar fields land under `metadata.*` not `suggestions.*`. Golden fixture folder for regression.

**Success for this step:** run on 5–10 local photos, produce valid manifests + crops, with **zero** Cloudflare dependency.

---

## 4. Optional LLM enrichment hooks (not core extract)

Add an **optional** second stage that reads a finished manifest and writes suggestions back without mutating raw OCR fields.

```bash
ocr-pipeline enrich --manifest ./out/batch-001/manifest.json --provider none
# later: --provider openai|anthropic|local
```

**Behaviour (locked)**
- Default provider: `none` (no-op; copies manifest unchanged) so CI and seed runs never require an API key
- When a real provider is configured later, it may fill only:
  - `suggestions.category_slug`
  - `suggestions.description`
  - `suggestions.location` (`country` / `city` / optional coords note)
  - `suggestions.char_checks[]` — per-occurrence `{ index, proposed_char, confidence, note }` as a second-pass checker
- **Never** overwrite `extracted_text_raw`, `ocr_raw_char`, `metadata.*`, or crop geometry
- Interface: `Enricher.enrich(manifest) -> manifest` so future async Workers/jobs call the same hook
- Do not implement paid provider clients in Plan 1 beyond a stub + `none` provider; wire the interface and schema slots only

---

## 5. Cloudflare infra + D1 schema (after pipeline)

- Create vinext Cloudflare Next.js app under `apps/web`
- Provision D1 `typescene`, R2 `typescene-images`, bindings, Workers observability
- Author `packages/db/migrations/0001_init.sql` **from** `packages/schema/FIELD_MAP.md` (tables: `users`, `categories`, `licences`, `photos`, `glyphs`, `glyph_occurrences`)
- Seed founder user, 8 categories, 3 licences
- Status enums and indexes as previously planned (`draft|pending|published|rejected`, etc.)

---

## 6. Import path (`tools/import`)

- Consume `manifest.json` only (same contract)
- Prefer `metadata.*` for publishable fields; ignore or store `suggestions.*` for later review UI
- **Insert glyph occurrences only where `include: true`** (after human review)
- Upload included crops (+ always original/thumb) to R2; upsert glyphs; insert photos/occurrences
- Idempotent on `photo_id` / content hash

---

## 7. Public web app (`apps/web`)

| Route | Purpose |
|---|---|
| `/` | Gallery-first homepage |
| `/photos/[id]` | Image, metadata, extracted text, glyph links |
| `/glyphs/[char]` | Specimens + links back to photos |
| `/explore` | category, country/city, text/character filters |

UI: contemporary museum × editorial; ink/neutrals + vermilion accents; no aged-paper look.

Contributor upload review (Plan 2/3): present the **candidate list** (crop + guess + suggested include); allow edit label + include/exclude before submit — same contract as local seed review.

---

## 8. Founding collection dry-run

- OCR `process` on one photo first → review candidates (include 香/美/港/專; optionally 三/樓; exclude noise) → then grow batch
- Optional `enrich --provider none` → import included only → verify gallery/glyph links
- Document operator workflow for growing to 50–100 launch photos

---

## Success criteria (Plan 1)

- OCR pipeline runs standalone, schema-valid, reusable later without Cloudflare
- Manifest captures human/EXIF metadata and slots for optional LLM suggestions
- Candidates support review fields: raw guess, editable label, suggested vs human include
- Vision focus (OpenRouter) + OCR helper; heuristics never auto-publish glyphs
- Public archive browse/search/glyph links work after import of **included** glyphs only
- Free-tier assumptions hold at seed scale

---

## Deferred

- Plan 2: Auth + upload + moderation
- Plan 3: Wire pipeline into post-upload async flow + **live glyph candidate review UI** + real LLM providers
- Plan 4: Bookmarks + collections
- Plan 5: Launch hardening
