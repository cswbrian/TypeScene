# Vision-led pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire `process` so Gemini owns focus candidates by default; OCR only snaps/tightens boxes (vision `box_norm` crop fallback).

**Architecture:** New `snap.py` merges `VlmResult` + OCR `GlyphCandidate`s into ranked occurrences. `process.py` calls identify when key present unless `--no-vlm`. Schema gains optional `box_source` + `suggestions.focus`.

**Tech Stack:** Existing typescene-ocr (Pillow, PaddleOCR optional, OpenRouter urllib), jsonschema, pytest.

**Spec:** [docs/superpowers/specs/2026-11-11-vision-led-pipeline-design.md](../specs/2026-11-11-vision-led-pipeline-design.md)

---

## File map

| File | Role |
| --- | --- |
| `tools/ocr-pipeline/src/typescene_ocr/snap.py` | Snap OCR→vision; emit occurrence drafts |
| `tools/ocr-pipeline/src/typescene_ocr/process.py` | Call VLM + snap; OCR-only fallback |
| `tools/ocr-pipeline/src/typescene_ocr/cli.py` | `--no-vlm` on process |
| `tools/ocr-pipeline/src/typescene_ocr/metadata.py` | `empty_suggestions` includes `focus: null` |
| `packages/schema/manifest.schema.json` | `box_source`, `suggestions.focus` |
| `packages/schema/FIELD_MAP.md` | Document new fields / ranking |
| `tools/ocr-pipeline/README.md` | Vision-default process |
| `tools/ocr-pipeline/tests/test_snap.py` | Unit tests for snap |
| `tools/ocr-pipeline/tests/test_manifest_schema.py` | Fixture with focus + box_source |

---

### Task 1: Snap unit + implementation

**Files:**
- Create: `tools/ocr-pipeline/src/typescene_ocr/snap.py`
- Create: `tools/ocr-pipeline/tests/test_snap.py`

- [x] **Step 1:** Failing tests — prefer overlapping same-char OCR box; else vision box_norm; `other`→`noise`; orphans noise
- [x] **Step 2:** Implement `snap_vision_to_ocr(...)` returning occurrence dict drafts (no crop files yet)
- [x] **Step 3:** pytest green

### Task 2: Schema + suggestions

**Files:**
- Modify: `packages/schema/manifest.schema.json`
- Modify: `packages/schema/FIELD_MAP.md`
- Modify: `tools/ocr-pipeline/src/typescene_ocr/metadata.py`
- Modify: `tools/ocr-pipeline/tests/test_manifest_schema.py`

- [x] **Step 1:** Add optional `box_source` enum; `suggestions.focus` object (additionalProperties ok for focus payload)
- [x] **Step 2:** Update FIELD_MAP ranking section to vision-led
- [x] **Step 3:** Schema test with vision fixture passes

### Task 3: Wire process + CLI

**Files:**
- Modify: `tools/ocr-pipeline/src/typescene_ocr/process.py`
- Modify: `tools/ocr-pipeline/src/typescene_ocr/cli.py`
- Modify: `tools/ocr-pipeline/tests/test_process.py` (mock VLM or `--no-vlm` path)
- Modify: `tools/ocr-pipeline/README.md`

- [x] **Step 1:** `process_image(..., use_vlm: bool | None = None)` — None means auto if key
- [x] **Step 2:** `--no-vlm` flag; batch passes through
- [x] **Step 3:** OCR-only tests still pass; README updated

### Task 4: Smoke on one seed photo

- [x] **Step 1:** `process` one photo with VLM (聯英行 or 龍城) → primary present, `suggestions.focus` set
- [x] **Step 2:** `process --no-vlm` same photo still writes manifest

---

## Done when

- pytest passes
- Vision-led manifest validates
- Seed smoke shows vision primary with crop + `box_source`
