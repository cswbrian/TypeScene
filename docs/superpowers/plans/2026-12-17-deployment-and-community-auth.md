# TypeScene — Deployment & Community Auth Plan

**Status:** Deployed live at `https://typescene.monsoonclub.co/` (media served via `https://media.typescene.monsoonclub.co/`) — Phases 1–3 + Phase 5 custom domain & R2 media domain live; pending Google Cloud Console callback confirmation for `typescene.monsoonclub.co`, Worker `caches.default` + Cloudflare alerts, Phase 4 (`/admin`), and Phase 5 bilingual UI
**Date:** 2026-12-17
**Target domain:** `https://typescene.monsoonclub.co/` (live; R2 media on `https://media.typescene.monsoonclub.co/`)

---

## 1. Locked Decisions

| Decision | Choice |
| --- | --- |
| **Day-1 access** | Public browsing without login; community contributors sign in via **Google SSO** to upload photos |
| **Moderation model** | **Publish immediately (`status = 'published'`)** and review post-publish (admin can unpublish/delete + suspend user; flip to `pending` queue via env flag only if abuse occurs) |
| **Auth implementation** | **Minimal** self-hosted Google OIDC (PKCE + state, via `arctic` or Web Crypto OIDC) inside the Worker, with hashed session tokens in D1 (`sessions` table) |
| **AI provider & quota** | **OpenRouter** (Gemini Flash + Qwen VL fallback — avoids HK Cloudflare PoP geo-blocks & enforces hard prepaid spend cap); **30 calls / user / UTC day** initially (`AI_DAILY_LIMIT=30`, admins exempt) |
| **Domain & media** | Deploy on `*.workers.dev` first with `Cache-Control: public, max-age=31536000, immutable` set in R2 `httpMetadata` + `/api/media/*`; support optional `MEDIA_BASE_URL` env var so attaching `https://typescene.monsoonclub.co/` + `media.typescene.monsoonclub.co` (R2 public domain) later drops image Worker/R2 quota to 0 on CDN hits |
| **Public caching & header** | **Option 1 (Anonymous SSR + `caches.default` + client-side shuffle):** keep public pages (`/`, `/glyphs/*`, `/photos/*`) 100% cookie-free with a static header (`圖庫` + `收集`, auth checked only on `/collect`, `/admin`, `/api/*`), eliminating D1 reads on cache hits (100k free pageviews/day); configure Cloudflare usage alerts to notify if approaching free limits |
| **Admin & unlimited usage** | Promote your account once directly in Cloudflare D1 (`UPDATE users SET role = 'founder' WHERE email = '...';`) after your first Google sign-in — simpler than an `ADMIN_EMAILS` env var; `founder`/`admin` roles bypass daily AI (30/day) and upload (20/day) caps |
| **Local vs. production workflow** | **Keep local dev isolated** (local Miniflare D1/R2 + `.dev.vars`); **do not** point localhost at production D1/R2. Update production data via the live `/collect` & `/admin` pages (logged in as `founder`) or Cloudflare D1 Console for one-off SQL |
| **Fastest path to prod testing** | Finish Phase 0 remote deploy first (live `*.workers.dev` URL in ~15 min), then ship Phases 1–3 (Google SSO + AI + Upload) immediately so you can upload and test directly in production ASAP |
| **Workers tier** | Start on **Workers Free** (\$0); upgrade to **Workers Paid (\$5/mo)** if multipart upload + SHA-256 hashing exceeds the 10 ms free-tier CPU limit |
| **Photo metadata** | Store allowlisted camera/EXIF metadata (make, model, lens, focal length, aperture, exposure, ISO; ≤ 2 KB JSON) in `photos.metadata_json` (extracted client-side before canvas re-encoding; GPS remains explicit opt-in via location fields) |
| **Bilingual UI** | Deferred to **Phase 5 (post-launch)** for faster MVP delivery; DB is already bilingual-ready (`categories.name_en`/`name_zh`, `city_key`, `licence.slug`) |
| **Scale target** | Plan for **~10k glyph occurrences**. Review and rationale: `scale_seo_review.md` (conversation artifact). Phase 6 below |
| **Homepage order & paging** | **Newest first** by default, with a **"most popular"** (specimen count) toggle. Keyset pagination (not `OFFSET`), ~60 tiles per page, infinite scroll plus a real `<a>` "more" link for crawlers/no-JS. Full shuffle is dropped; optionally shuffle tiles **within** a page client-side. Backed by a `glyph_stats` summary table (one row per character), so the homepage and `?q=` search read ~60 rows instead of scanning all occurrences |
| **Contributor handles** | Auto-generated at first login from `display_name` (lowercase, unsafe characters stripped, `-2`/`-3` suffix on collision), stored as unique `users.handle`, used in `/contributors/<handle>`. Internal user IDs are never exposed. Editable later; old handles must redirect to the new one |
| **Cache freshness (hybrid)** | Anonymous pages cached via `caches.default`: homepage and browse lists use a **5-minute TTL** (new uploads may take up to ~5 min to appear for logged-out visitors). **Delete/unpublish purges** the affected photo and glyph pages immediately. Requests with a session cookie bypass the cache, so uploaders and admins see changes at once |
| **Anonymous request budget** | A non-HttpOnly "signed-in" hint cookie set at login and cleared at logout. `HeaderAccount` and `OwnerEdit` call the API **only when it is present**, so logged-out visitors make 0 extra requests. Owner check becomes one `/api/auth/me` call compared against a `contributorId` in the HTML (replaces the per-card `/api/photos/:id` calls); server-side checks on PUT/DELETE stay authoritative |
| **Font type taxonomy (`字體／書體`)** | **9 generic Chinese street styles** (`kaishu` 楷書, `beiwei` 北魏, `lishu` 隸書, `xingcao` 行草, `zhuanshu` 篆書, `songming` 宋／明體, `heiti` 黑體, `yuanti` 圓體, `meishuzi` 美術／裝飾字) detected in the same OpenRouter Vision call (0 extra AI calls), stored **per glyph** (`glyph_occurrences.font_type_slug`) with a 1-click photo-level default bar + per-character override in `/collect`, and `/fonts` + `/fonts/[slug]` browse pages backed by `font_stats` |
| **Crop quality warnings** | Slice `crop.png` from native `photo.image` (instead of downscaled 2400 px `originalCanvas`); run **100% client-side, non-blocking** checks: native pixel size (`< 64 px` strong `過小` warning, `64–119 px` subtle `低清` badge) **plus** a `64 × 64` grayscale 3×3 Laplacian variance blur check (`模糊` when `≥ 120 px` and out-of-focus); deprioritize `< 64 px` crops when picking homepage cover tiles in `glyph_stats` |
| **Multi-select categories (`類別`)** | Replace single `photos.category_id` with `photo_categories (photo_id, category_id)` junction table and **10 multi-select tags** grouped into **場景／載體** (`shop-signs` 招牌店面, `street-signs` 街道標示, `architecture` 建築門額, `transit` 交通車身, `posters-print` 海報印刷, `packaging-objects` 包裝器物) and **工藝／材質** (`neon` 霓虹燈, `lightbox-acrylic` 燈箱膠牌, `carved-3d` 立體雕刻, `hand-painted` 手寫手繪); drop `other` (`其他／未分類`) |

---

## 2. Target Architecture

```mermaid
flowchart LR
  V[Visitor] -->|"GET /, /glyphs/*, /photos/*"| W["Cloudflare Worker (vinext)"]
  W --> D1[(D1: typescene)]
  V -->|"GET /api/media/* (1yr immutable cache)"| W --> R2[(R2: typescene-images)]

  U[Contributor] -->|"/auth/google (OIDC + PKCE)"| G[Google OAuth 2.0]
  G -->|"/auth/google/callback"| W
  W -->|"__Host-session cookie"| U

  U -->|"/collect"| W
  W -->|"POST /api/collect/characters (session + 30/day quota)"| OR["OpenRouter (Gemini Flash, capped key)"]
  W -->|"POST /api/collect (status = published)"| D1
  W -->|"original + thumb + crops"| R2

  A[Admin] -->|"/admin: review recent, unpublish, suspend"| W
```

---

## 3. Current Gaps vs. Day-1 Target

| Area | Current state | Day-1 change |
| --- | --- | --- |
| **AI endpoint** | Vite dev-only middleware (`/__collect/characters` in `apps/web/collect-dev.ts`), reads `.env` on laptop | Move core handler to Worker route `POST /api/collect/characters` reading Worker secret `OPENROUTER_API_KEY`; keep dev fallback working locally |
| **Publish endpoint** | `POST /api/collect` rejects non-localhost / non-dev (`localCurator`), hardcodes `contributor_id = "founder"` | Require valid session cookie, enforce same-origin + upload caps, attribute to `session.user.id`, insert as `published` (or `pending` if `REQUIRE_MODERATION=true`) |
| **`/collect` UI** | Hidden from nav in prod; fetches `/__collect/characters` | Show `收集` (or `上載`) in header; prompt Google sign-in when logged out; call `/api/collect/characters` |
| **Media & public caching** | `/api/media/[...key]` sets `max-age=3600`; `/` shuffles on the server and scans all `glyph_occurrences` every visit | Set `public, max-age=31536000, immutable` in R2 `httpMetadata` + `/api/media`; add `MEDIA_BASE_URL` for R2 public domain; move `/` shuffle client-side and cache anonymous public HTML in Worker `caches.default` (0 D1 reads on hit) |
| **Admin safety valve** | None | Minimal `/admin` view for `founder`/`admin` roles to see recent uploads, unpublish bad uploads (removing R2 objects), and suspend abusive accounts |
| **Legacy offline pipeline** | `tools/ocr-pipeline/` (~979 MB), `tools/import/`, `packages/schema/`, `data/` | Remove obsolete offline batch pipeline and update root `README.md` |
| **Cloudflare bindings** | Placeholder D1 UUID in `apps/web/cloudflare.config.ts`; `db:migrate:remote` stub | Provision real D1 + R2, wire remote migrations and secrets |

---

## 4. Detailed Design

### 4.1 Minimal Google OIDC & Sessions
- **Dependencies:** Zero external auth packages — implemented directly with Web Crypto API (`crypto.subtle` for PKCE S256 & SHA-256 session hashing) and native `fetch()` in `lib/auth-core.ts` + `lib/auth.ts`.
- **Provider scope for MVP:** Google only today, stored via a generic `oauth_accounts` table (`provider = 'google'`) so additional SSO providers can be added later without schema changes (auto-linking by `email` when `email_verified === true`).
- **Routes:**
  - `GET /api/auth/google`: validate `redirect_uri` against explicit `APP_ORIGIN` allowlist, generate `state` + `codeVerifier`, store in short-lived `HttpOnly` cookies (10 min), redirect to Google (`openid email profile`).
  - `GET /api/auth/google/callback`: verify `state`, exchange code with `codeVerifier`, decode/verify ID token, require `email_verified === true`, resolve/upsert `users` + `oauth_accounts`, prune expired sessions for that user (`DELETE FROM sessions WHERE user_id = ? AND expires_at < datetime('now')`), create a 32-byte random session token, store `SHA-256(token)` in `sessions` (30-day expiry), set `__Host-session` cookie (`__Host-` in HTTPS prod, `session` on `http://localhost`).
  - `POST /api/auth/logout`: verify same-origin `Origin` against `APP_ORIGIN`, delete session row from D1, clear cookie.
- **Roles:**
  - New accounts default to `role = 'contributor'`, `status = 'active'`.
  - After your first Google sign-in on production, promote your account once in Cloudflare D1 Console (or CLI):
    `UPDATE users SET role = 'founder' WHERE email = '<your-email>';`
  - `role IN ('founder', 'admin')` bypasses daily AI (30/day) and upload (20/day) quotas and unlocks `/admin` (single source of truth in D1; no extra `ADMIN_EMAILS` secret needed).
- **Google Cloud Console setup (free):**
  - Click **Publish App** on the OAuth consent screen before public launch (otherwise OAuth stays in Testing mode and blocks non-test users; `openid email profile` requires no Google verification review).
  - Authorized redirect URIs:
    - `http://localhost:5173/api/auth/google/callback`
    - `https://<worker-subdomain>.workers.dev/api/auth/google/callback`
    - `https://typescene.monsoonclub.co/api/auth/google/callback` (add when DNS is ready)

### 4.2 Database Migration (`packages/db/migrations/0003_auth_and_quotas.sql`)

Minimal additive migration on top of `0001_init.sql` + `0002_city_key.sql`:

```sql
PRAGMA foreign_keys = ON;

-- 1. Account moderation flag on existing users table
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'suspended'));

-- 2. Generic SSO account links (Google for MVP; ready for Apple/GitHub later)
CREATE TABLE oauth_accounts (
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, provider_user_id)
);

CREATE INDEX oauth_accounts_user_id_idx ON oauth_accounts(user_id);

-- 3. Server-side sessions (cookie token stored SHA-256 hashed)
CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE INDEX sessions_user_id_idx ON sessions(user_id);
CREATE INDEX sessions_expires_at_idx ON sessions(expires_at);

-- 4. Per-user daily AI quota counter (day = 'YYYY-MM-DD' UTC)
CREATE TABLE ai_usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (user_id, day)
);

-- 5. Flexible photo/EXIF metadata (camera make/model, lens, focal length, ISO, etc.)
ALTER TABLE photos ADD COLUMN metadata_json TEXT;

-- 6. Scalability indexes for D1 row-read efficiency
CREATE INDEX glyph_occurrences_label_idx ON glyph_occurrences(label);
CREATE INDEX photos_contributor_created_idx ON photos(contributor_id, created_at);
CREATE INDEX photos_status_created_idx ON photos(status, created_at DESC);
```

- **Note on future homepage scaling (1,000+ photos):** `listPublishedGlyphOccurrences()` currently scans all `glyph_occurrences`. When the archive grows past ~1,000 photos, cache `specimen_count` + `cover_occurrence_id` directly on the existing `glyphs` table (or paginate `/`) to stay well under D1's 5M row reads/day free limit.
- **Note on docs:** Once `0003` is applied, add a summary of all 9 tables to `packages/db/README.md`.

### 4.3 AI Endpoint Protection (`POST /api/collect/characters`)
Guards run in strict order before calling OpenRouter:
1. **Kill switch:** If `AI_ENABLED === "false"`, return `503` (editor gracefully falls back to manual box drawing).
2. **Origin check:** `Origin` header must match allowlisted `APP_ORIGIN` / request origin (applies to all mutating `POST` routes: `/api/auth/logout`, `/api/collect`, `/api/collect/characters`, `/api/admin/*`).
3. **Auth check:** Require active (`status = 'active'`) signed-in user (`401` / `403`).
4. **Payload checks:** `Content-Type: image/jpeg`, stream-count request body up to 5 MB (never trust `Content-Length` alone), and verify JPEG SOI header (`0xFF 0xD8`).
5. **Atomic daily quota (30/day):**
   - For non-admin users, run an atomic D1 upsert/increment on `ai_usage` where `count < ?` (`AI_DAILY_LIMIT`, default `30`). If 0 rows updated, return `429` with a friendly message (user can still draw boxes manually).
6. **Provider safety:**
   - Pin model server-side (`OPENROUTER_MODEL`, default `google/gemini-3.8-flash` or current Flash slug).
   - Dedicated OpenRouter API key with a hard monthly credit limit set in OpenRouter settings.

### 4.4 Immediate Publish + Post-Publish Review Safety Net
- **Immediate publish:** `publish()` inserts `status = 'published'` unless `REQUIRE_MODERATION === "true"` (in which case it inserts `'pending'`, giving an instant emergency brake without a code rewrite).
- **Upload limits & rights confirmation:**
  - Cap client-side canvas export in `/collect` instead of `Infinity`: `original` ≤ 2400–3000 px max edge, `crop` ≤ 800 px max edge (reduces R2 storage and keeps Worker CPU well within the 10 ms free limit).
  - Require licence selection + rights confirmation checkbox in `/collect` on upload.
  - Enforce per-file size caps after `request.formData()` (don't rely on `Content-Length` alone): `original` ≤ 10 MB, `thumb` ≤ 1 MB, each `crop` ≤ 512 KB, max 40 crops.
  - Cap contributors at e.g. `UPLOAD_DAILY_LIMIT = 20` photos/day via `SELECT COUNT(*) FROM photos WHERE contributor_id = ? AND created_at >= datetime('now', '-1 day')`.
  - Derive `country` from `city_key` in `lib/publish.ts` when `country` is not submitted explicitly.
- **Attribution & privacy:**
  - Photo detail page (`/photos/[id]`) shows contributor `display_name` (never email).
  - Canvas re-encoding in `/collect` strips raw EXIF/GPS from the uploaded JPEG; safe camera EXIF fields (make, model, lens, focal length, aperture, exposure, ISO) are extracted client-side into `metadata_json` and validated server-side (allowlisted keys only, ≤ 2 KB JSON).
  - Add a "移除精確位置" opt-out toggle next to `PlaceMap` in `/collect` so contributors can keep the city without publishing exact GPS `lat`/`lng`.
- **Post-publish admin page (`/admin`):**
  - Accessible only to `role IN ('founder', 'admin')`.
  - Lists newest uploads with contributor name, thumbnail, extracted characters, and two 1-click actions:
    - **Unpublish** (sets `photos.status = 'rejected'` and deletes **all** R2 keys for that photo—`r2_original_key`, `r2_thumb_key`, and every `glyph_occurrences.r2_crop_key`—while keeping the `photos` row so the SHA-256 `409` duplicate check blocks re-uploading the same bad image).
    - **Suspend user** (`users.status = 'suspended'`, deletes their sessions, optionally unpublishes their uploads).

### 4.5 Public Caching & Quota Alerts
- **Anonymous public pages:** `/`, `/glyphs/[char]`, and `/photos/[id]` never read the session cookie and render a stateless header (`圖庫` + `收集`). Auth state is only read on `/collect`, `/admin`, and `/api/*`.
- **Client-side wall shuffle:** Render `/` deterministically on the server so it is cacheable, and shuffle the character wall order on the client in a tiny client component.
- **Worker `caches.default`:** Cache `GET` responses for `/` (e.g. `s-maxage=300`) and `/glyphs/*` + `/photos/*` (`s-maxage=3600`) in Cloudflare's edge cache via `caches.default`, and purge `/` (and the affected photo/glyph URLs) on publish/unpublish. Public cache hits consume **0 D1 row reads**.
- **R2 `httpMetadata.cacheControl`:** Write `cacheControl: "public, max-age=31536000, immutable"` when calling `IMAGES.put(...)` in `lib/publish.ts` so once `media.typescene.monsoonclub.co` is attached to R2, Cloudflare CDN caches images with **0 Worker requests** and **0 R2 Class B ops on cache hits**.
- **Quota alerts (Cloudflare Dashboard — free):** Enable notifications at **80%** of free-tier limits for Workers daily requests (100k/day), D1 daily row reads (5M/day), and R2 storage (10 GB), plus an OpenRouter low-credit email alert. If daily pageviews ever approach 100k/day, either upgrade to Workers Paid (\$5/mo) or move public pages to static assets + R2 JSON snapshots.

### 4.6 Local Development vs. Production Workflow
- **Local (`pnpm run dev`):** Always runs against isolated **local Miniflare D1 & R2** (`apps/web/.cloudflare/state/`) with secrets in `.dev.vars` (gitignored) and `http://localhost:5173/api/auth/google/callback` in Google Cloud Console. Safe to test migrations, upload flows, and edits without risking live data.
- **Production data updates:** Do **not** bind localhost to production D1/R2. Once Phases 1–3 are live, upload/manage photos directly through the production site (`/collect`, `/admin`) signed in as `founder`, and use Cloudflare Dashboard D1 Console (or `cf d1 execute --remote`) for one-off SQL updates.
- **Deploy loop:** Test code + `pnpm run db:migrate:local` + `pnpm run test` locally → apply `db:migrate:remote` → `pnpm run deploy`.

---

## 5. File Map for Implementation

| File | Planned Change |
| --- | --- |
| `packages/db/migrations/0003_auth_and_quotas.sql` | Add `users.status`, `oauth_accounts`, `sessions`, `ai_usage`, `photos.metadata_json`, and scalability indexes (`glyph_occurrences(label)`, `photos` indexes) |
| `packages/db/README.md` | Document full 9-table schema reference after `0003` is applied |
| `apps/web/cloudflare.config.ts` | Real D1 UUID; typed env vars (`APP_ORIGIN`, `MEDIA_BASE_URL`, `AI_DAILY_LIMIT`, `UPLOAD_DAILY_LIMIT`, `REQUIRE_MODERATION`, `AI_ENABLED`) |
| `apps/web/lib/media.ts` + `lib/media.test.ts` | *(Done)* Pure `buildMediaUrl()` helper supporting optional `MEDIA_BASE_URL` (falls back to `/api/media/...`) |
| `apps/web/lib/shuffle.ts` + `lib/shuffle.test.ts` | *(Done)* Pure Fisher–Yates `shuffle()` helper for client-side wall ordering |
| `apps/web/app/character-wall.tsx` | *(Done)* Client wall component replacing `specimen-link.tsx` so `/` SSR stays deterministic and edge-cacheable |
| `apps/web/lib/db.ts` | *(Done)* Wired `MEDIA_BASE_URL` into `mediaUrl()` and trimmed unused `listGlyphSpecimens()` columns |
| `docs/architecture.md` | *(Done)* Living system architecture & caching reference |
| `apps/web/lib/auth.ts` | Session cookie parsing, `getCurrentUser()`, Google OIDC helper, `APP_ORIGIN` origin check, expired-session pruning on login, `requireUser()`, `requireAdmin()` |
| `apps/web/lib/i18n.ts` | *(Phase 5)* Lightweight `zh-Hant` / `en` dictionary + locale switcher |
| `apps/web/app/api/auth/google/route.ts` | Start Google OAuth PKCE login |
| `apps/web/app/api/auth/google/callback/route.ts` | Verify callback, upsert user, set session cookie |
| `apps/web/app/api/auth/logout/route.ts` | Clear session in D1 + cookie |
| `apps/web/lib/vision.ts` | Shared OpenRouter character-box prompt + call logic (extracted from `collect-dev.ts`) |
| `apps/web/app/api/collect/characters/route.ts` | Protected Worker AI route (auth + 30/day quota + JPEG validation) |
| `apps/web/collect-dev.ts` | Remove or delegate to Worker route once local Worker secrets (`.dev.vars`) are used |
| `apps/web/app/collect/metadata.ts` | Extract allowlisted camera/EXIF fields (make, model, lens, focal length, aperture, exposure, ISO) alongside location & date |
| `apps/web/lib/publish.ts` | Validate & store allowlisted `metadata_json` on `photos`, write immutable `cacheControl` in R2 `httpMetadata`, derive `country` from `city_key`, purge `/` cache on publish, support configurable `published`/`pending` status |
| `apps/web/app/api/collect/route.ts` | Replace `localCurator()` with `requireUser()`, daily upload cap, rights confirmation check |
| `apps/web/app/collect/page.tsx` | Switch AI fetch to `/api/collect/characters`, show Google sign-in prompt if logged out, cap export size (`original` ≤ 2400–3000 px, `crop` ≤ 800 px), add GPS opt-out toggle & rights confirmation checkbox, forward extracted `metadata_json`, handle `429` quota message |
| `apps/web/app/layout.tsx` | Keep stateless public nav (`圖庫` + `收集`) so public pages remain 100% cacheable |
| `apps/web/app/photos/[id]/page.tsx` | Display contributor `display_name` and camera/EXIF metadata (when present) |
| `apps/web/app/admin/page.tsx` + `app/api/admin/...` | Minimal post-publish review list with unpublish (delete all R2 keys + purge cache) & suspend actions |
| `apps/web/app/api/media/[...key]/route.ts` | Upgrade `Cache-Control` to `public, max-age=31536000, immutable` |
| `apps/web/app/page.tsx` | Remove hardcoded seed `featured` character list, use dynamic large-tile rule (`specimen_count >= 2`), move shuffle client-side so `/` is edge-cacheable |
| `apps/web/app/explore/page.tsx` | Delete (launching fresh on `typescene.monsoonclub.co`) |
| `apps/web/app/api/health/route.ts` | Return generic `"error"` instead of raw `err.message` in production |
| `apps/web/app/collect/examples.ts` | Remove unused `chinatown` fixture (keep `salon` for `boxes.test.ts`) |
| `tools/`, `packages/schema/`, `data/`, duplicate spec, `.gitignore`, `README.md` | Remove obsolete offline Python OCR/importer pipeline + seed data + duplicate spec; add `*.tsbuildinfo` to `.gitignore`; update `README.md` |

---

## 6. Implementation Checklist

- [ ] **Phase 0 — Legacy Cleanup, Cloudflare Infrastructure & Caching Foundation**
  - **Local cleanup & code prep (done):**
    - [x] Remove obsolete offline pipeline (`tools/ocr-pipeline/`, `tools/import/`, `packages/schema/`, `data/`), duplicate `docs/superpowers/specs/2026-11-05-typescene-mvp-spec.md`, and `apps/web/app/explore/page.tsx`; add `*.tsbuildinfo` to `.gitignore` and update root `README.md`, `apps/web/README.md`, `packages/db/README.md`, and `docs/architecture.md`
    - [x] Clean up `app/api/health/route.ts` (hide raw error messages in prod), `app/page.tsx` + `app/character-wall.tsx` (remove hardcoded seed `featured` list, replace `specimen-link.tsx`, move shuffle client-side with `lib/shuffle.ts`), `lib/db.ts` + `lib/media.ts` (drop unused `r2_thumb_key`/`date_photographed` from `listGlyphSpecimens()` + add optional `MEDIA_BASE_URL`), `app/collect/examples.ts` (drop unused `chinatown`), and add `pnpm test` script
    - [x] Set `Cache-Control: public, max-age=31536000, immutable` on `/api/media/[...key]`
  - **Cloudflare remote setup:**
    - [x] Create production D1 (`typescene`, UUID `9ced668d-b870-4abd-8f5b-bbb0813569ab`, APAC) and R2 (`typescene-images`, APAC), update `cloudflare.config.ts` (with Workers Logs + Traces observability) and `db:migrate:remote`
    - [x] Apply migrations `0001`–`0003` remotely and verify live deploy at `https://typescene.still-salad-f965.workers.dev`
    - [ ] Add Worker `caches.default` caching for anonymous public pages (`/`, `/glyphs/*`, `/photos/*`)
    - [ ] Enable Cloudflare Dashboard usage alerts (80% of free Workers requests, D1 row reads, and R2 storage)
- [x] **Phase 1 — Minimal Google SSO & D1 Sessions**
  - [x] Write and apply migration `0003_auth_and_quotas.sql` (local + remote) and update `packages/db/README.md` with the 9-table schema summary
  - [x] Implement `/api/auth/google`, `/api/auth/google/callback`, `/api/auth/logout`, `lib/auth-core.ts` (+ unit tests), `lib/auth.ts`, and `lib/env.ts` (including `APP_ORIGIN` validation and expired-session pruning on login)
  - [x] Keep public header in `layout.tsx` stateless (`圖庫` + `收集`); show Google sign-in / sign-out controls inside `/collect`
  - [x] Configure Google Cloud OAuth credentials, click **Publish App** on consent screen, and set Worker secrets (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_ORIGIN`)
  - [x] Sign in once on production with your Google account and promote yourself in D1 (`UPDATE users SET role = 'founder' WHERE email = 'brianleung1017@gmail.com';`) for unlimited AI/upload quota
- [x] **Phase 2 — Protected AI Endpoint (30/day Quota)** *(code complete; set `OPENROUTER_API_KEY` secret in Cloudflare on deploy)*
  - [x] Extract OpenRouter vision call into `lib/vision.ts` (+ unit tests) with Gemini Flash + Qwen VL fallback and create `POST /api/collect/characters` (origin check, session auth, stream-counted 5 MB JPEG cap)
  - [x] Add atomic 30/day `ai_usage` check (`lib/quota.ts`), `AI_ENABLED` kill switch, and `.dev.vars.example`
  - [x] Point `/collect` client to `/api/collect/characters`, handle `429` gracefully (manual boxes still work), and remove legacy `collect-dev.ts` + `collect-dev.test.ts`
- [x] **Phase 3 — Community Uploads & Photo Metadata (Immediate Publish)** *(code complete)*
  - [x] Cap client-side export in `/collect` (`original` ≤ 2400 px, `crop` ≤ 800 px) and add a "移除精確位置" GPS opt-out toggle next to `PlaceMap`
  - [x] Extract allowlisted camera/EXIF metadata in `collect/metadata.ts` + `lib/exif.ts` (+ unit tests); validate allowlist + ≤ 2 KB cap and save into `photos.metadata_json` in `lib/publish.ts`
  - [x] Derive `country` from `city_key` in `lib/publish.ts` when not explicitly submitted
  - [x] Update `GET/POST /api/collect` and `lib/publish.ts` to use authenticated user ID, write `cacheControl: "public, max-age=31536000, immutable"` in R2 `httpMetadata`, enforce per-file size limits after `formData()`, check rights confirmation + 20/day upload cap, and support `REQUIRE_MODERATION` env toggle (default `false` → `published`) *(cache purge on publish will be wired together with Worker `caches.default` in Phase 0 remote)*
  - [x] Show contributor `display_name` and photo EXIF metadata on `/photos/[id]`
- [ ] **Phase 4 — Post-Publish Admin Safety Net**
  - [ ] Build minimal `/admin` page + action endpoint (with `Origin` check) to unpublish (`status = 'rejected'` + delete original, thumb, and all crop R2 keys + purge cached HTML) and suspend users
- [ ] **Phase 5 — Launch Verification, Custom Domain & Bilingual UI**
  - [ ] Test full Google login → AI detect → publish → unpublish flow on `*.workers.dev`
  - [ ] Measure Worker CPU time on real mobile photos; stay on Free (\$0) or flip to Workers Paid (\$5/mo) if >10 ms CPU
  - [x] Connect `https://typescene.monsoonclub.co/` in Cloudflare Workers custom domains (`domains` in `cloudflare.config.ts`), update `APP_ORIGIN` *(verify its callback URL `https://typescene.monsoonclub.co/api/auth/google/callback` is added in Google Cloud Console)*
  - [x] Attach `media.typescene.monsoonclub.co` directly to R2 bucket (`typescene-images`) and set `MEDIA_BASE_URL` so image delivery bypasses the Worker completely
  - [ ] Add lightweight `zh-Hant` / `en` UI dictionary (`lib/i18n.ts`) and header language switcher using existing `categories.name_en`/`name_zh`, `city_key`, and `licence.slug` (prefer URL-based `?lang=en` or `/en` if edge HTML caching is wanted later)
- [ ] **Phase 6 — Scale to ~10k Glyphs, Browse Pages & SEO** *(in priority order; decisions in section 1)*
  - [x] Add the signed-in hint cookie; make `HeaderAccount`/`OwnerEdit` skip API calls when it is absent; replace per-card `/api/photos/:id` owner checks with one `/api/auth/me` comparison
  - [x] Migration `0004`: `glyph_stats` table (`label` PK, `specimen_count`, cover occurrence/photo/crop key, `last_added_at`) with popular and recent indexes; update it inside the publish/update/delete D1 batches; backfill from existing data
  - [x] Homepage: first page SSR (~60 tiles), keyset-paginated `GET /api/wall`, infinite scroll + crawlable "more" link, newest/popular toggle, indexed `?q=` lookup (cap ~20 characters)
  - [x] Worker `caches.default` for anonymous GETs (`/`, `/glyphs/*`, `/photos/*`, browse pages, `/api/wall`) with `s-maxage=300, stale-while-revalidate`; bypass on session cookie; purge photo/glyph URLs on delete/unpublish
  - [x] Glyph page: `LIMIT` + pagination, index `glyph_occurrences(label, id DESC)`
  - [x] SEO: per-page `generateMetadata`, canonical URLs, `noindex` for `?q=` and `/collect`, Open Graph/Twitter images from `media.`, JSON-LD (`ImageObject` with licence/creator, `CollectionPage`, `BreadcrumbList`), `sitemap.xml` (+ image entries) and app-defined `robots.txt`
  - [x] Browse routes `/cities/[city_key]`, `/categories/[slug]`, `/contributors/[handle]` with composite indexes `(<key>, status, published_at DESC, id)`; count tables (`city_stats`, `category_stats`, `contributor_stats`) instead of live `COUNT(*)`; add `users.handle` (unique, auto-generated); link city/category/uploader on photo and glyph pages
  - [ ] Performance: tile `width`/`height`, WebP crops, subset/self-hosted Noto Serif TC; cap original upload size (R2 free tier is 10 GB — verify current original/thumb sizes first)
- [ ] **Phase 7 — Font Type Detection, Crop Quality Warnings & Multi-Select Categories** *(plan: `typography_quality_categories_plan.md`; implemented locally — pending user verification before prod D1 migration & deploy)*
  - [x] Migration `0005`: seed `font_types` (9 styles), add `glyph_occurrences.font_type_slug` + index, create `font_stats` summary table, create `photo_categories (photo_id, category_id)` junction table, add `categories.group_kind` (`context` / `craft`) and migrate existing 8 single-select categories to the 10 multi-select tags (dropping `other`) *(applied to `--local` D1; pending prod D1 apply)*
  - [x] AI Vision (`lib/vision.ts`): extend `VISION_PROMPT` and parser to return `category_slugs: string[]` (1–3 tags) and per-item `font_type` (`font_types.slug`) with unit tests
  - [x] Crop quality & native slicing (`app/collect/`): slice glyph crops from native `photo.image`, add pure client-side pixel-resolution (`< 64 px` / `64–119 px`) + `64 × 64` 3×3 Laplacian blur detector with badges & non-blocking summary notice, and deprioritize `< 64 px` crops in `glyph_stats` cover selection
  - [x] Upload & Edit UI (`app/collect/page.tsx`, `lib/publish.ts`, `lib/stats.ts`): multi-select category chips (2 rows: 場景／載體 + 工藝／材質), photo-level default `字體` bar + per-glyph font override in crop editor, and atomic `photo_categories` + `font_stats` + `category_stats` sync on publish/edit/delete
  - [x] Display, Browse & SEO: render multi-category & font links on `/photos/[id]` and `/glyphs/[char]`, add `/fonts` and `/fonts/[slug]` browse routes (edge-cached via `worker.ts`), and include `/fonts/*` in `sitemap.xml`

---

## 7. Expected Monthly Cost

| Component | Tier | Monthly Cost |
| --- | --- | --- |
| Cloudflare Workers | Free (or Paid if upload CPU > 10 ms) | **\$0** (or **\$5**) |
| Cloudflare D1 | Free (5 GB, 5M row reads/day) | **\$0** |
| Cloudflare R2 | Free (10 GB storage, 0 egress) | **\$0** |
| Google OAuth 2.0 | Free | **\$0** |
| OpenRouter (Gemini Flash) | Pay-as-you-go with hard credit cap | **~\$0–5** (capped) |
| Custom domain (`typescene.monsoonclub.co`) | Existing `monsoonclub.co` subdomain | **\$0** incremental |
