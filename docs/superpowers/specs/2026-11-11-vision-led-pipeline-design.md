# Vision-led text recognition pipeline

Date: 2026-11-11  
Status: approved design (awaiting implementation)  
Related: [spec.md](../../../spec.md) §10, seed bench `data/out/bench/holistic-ocr-vs-vlm.md`

## Goal

Meet the typography-archive requirement: **right signs, right Traditional characters, reviewable glyph crops**, without OCR deciding focus or vision silently publishing.

Bench lesson: Gemini Flash hits primary focus 6/6; OCR cluster rank 3/6. OCR still finds most glyphs as boxes (~92% any-candidate recall) but often ranks the wrong sign (e.g. poster over stone 聯英行).

## Approach (locked)

**Vision owns the candidate list; OCR supplies boxes.**

1. Vision identify (OpenRouter, default Gemini Flash) proposes primary / secondary / other groups + chars + optional `box_norm`.
2. Local OCR (Paddle + upper-band) detects boxes.
3. Snap: for each vision char, prefer an overlapping/near OCR box with the same Han character; else crop from vision `box_norm`.
4. Unmatched OCR detections remain as `noise` for dismiss.
5. Human `include` / `label` remains the only publish gate.

Rejected: OCR-owned list with vision re-rank only (misses vision-only façade finds); dual parallel lists (more UI, no clearer rows).

## Defaults

| Setting | Value |
| --- | --- |
| Vision in `process` | **On by default** when `OPENROUTER_API_KEY` is set |
| Disable | `--no-vlm` |
| No key | OCR-only path; log that focus is low-trust |
| Model | `OPENROUTER_MODEL` / default `google/gemini-2.5-flash` |
| Missing OCR box | Crop from vision `box_norm`; mark `box_source: "vision"` |
| Traditional | Never auto-convert Simplified ↔ Traditional |
| Auto-publish | Never; `include` stays false unless existing dominant-primary rule applies to vision primary |

## Pipeline

```
photo
  → vision identify (unless --no-vlm / no key)
  → OCR full-frame + upper-band
  → snap OCR boxes onto vision chars
  → emit occurrences (vision-led) + orphan OCR as noise
  → write suggestions.focus + crops
  → human review → publish include:true only
```

## Manifest changes (schema 1.0.0, additive)

### `suggestions.focus`

Store the vision payload (model, prompt_version, notes, focus groups). Suggestions only; never overwrite metadata or human decisions.

### Occurrence fields

| Field | Change |
| --- | --- |
| `focus_rank` | From vision role: `primary` / `secondary` / `other`→`noise` |
| `cluster_id` | Vision group index (0-based among focus groups); orphans `-1` |
| `cluster_label` | Vision group `text` |
| `label` / `ocr_raw_char` | Vision char when vision-led; OCR char for orphans |
| `bbox` / `crop_file` | OCR box if snapped; else vision `box_norm` → pixels |
| `box_source` | **New optional:** `"ocr"` \| `"vision"` |
| `suggested_include` | `true` only for vision primary when that group is the sole primary (or clearly dominant vs other vision groups); else false |
| `include` | Same rule as today for auto-seed; human overrides |

OCR-only mode keeps today’s cluster heuristics and omits `suggestions.focus` / may omit `box_source` or set `"ocr"`.

## CLI

```bash
ocr-pipeline process --input data/inbox --output data/out/batch-004
ocr-pipeline process ... --no-vlm          # force OCR-only
ocr-pipeline identify ...                  # unchanged
ocr-pipeline bench ...                     # unchanged
ocr-pipeline review --manifest ...         # sort by focus (already)
```

## Tests (minimal)

- Snap: same-char overlapping OCR box preferred over vision box.
- Fallback: no OCR match → bbox from `box_norm`, `box_source=vision`.
- Role map: vision `other` → occurrence `noise`.
- Schema validates a vision-led photo fixture.

## Out of scope

- Cloudflare / D1 / public app
- Second vision model in the hot path
- Secondary-neon prompt tuning (小菜王 sublines)
- Removing upper-band OCR
- Reworking enrich providers beyond storing `suggestions.focus`

## Success check

Re-process seed inbox with key present: stone 聯英行 appears as primary with a crop; review lists primary before noise; manifest validates; `--no-vlm` still produces a usable OCR-only batch.
