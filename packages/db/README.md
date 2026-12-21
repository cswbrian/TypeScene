# TypeScene D1 Database

SQLite migrations for Cloudflare D1 (`DB` binding in [`apps/web/cloudflare.config.ts`](../../apps/web/cloudflare.config.ts)).

## Current Tables (`0001`–`0008`)

| Table | Purpose |
| --- | --- |
| `users` | Contributor and admin accounts (`id`, `email`, `display_name`, `role`, `status`, `created_at`) |
| `oauth_accounts` | Generic SSO provider links (`provider`, `provider_user_id` → `user_id`) |
| `sessions` | Hashed server-side session tokens (`id_hash`, `user_id`, `expires_at`) |
| `ai_usage` | Per-user UTC daily AI call counter (`user_id`, `day`, `count`) |
| `categories` | Seeded bilingual photograph categories (`slug`, `name_en`, `name_zh`) |
| `licences` | Seeded reuse licences (`cc-by-4.0`, `cc-by-nc-4.0`, `all-rights-reserved`) |
| `photos` | Photographs, location (`city`, `city_key`, `country`, `lat`, `lng`), `metadata_json` (allowlisted EXIF), R2 keys, `status` |
| `glyphs` | Unique Chinese characters + optional `search_alias` |
| `glyph_occurrences` | Individual cropped character occurrences per photograph (`label`, `ocr_raw_char`, bbox, `r2_crop_key`) |
| `corrections` | Pending and reviewed community edit suggestions (`payload_json`, `base_updated_at`, `status`) |
| `audit_events` | Append-only log of publish, edit, unpublish, and correction review actions |

## Local Apply

From `apps/web`:

```bash
pnpm run db:migrate:local
```

Uses the D1 binding configured in `apps/web/cloudflare.config.ts` with local
Miniflare state under `apps/web/.cloudflare/`. The local state is generated and
ignored by Git; do not edit its SQLite files directly.

## Remote Apply

The production D1 and R2 resources are already configured in
`apps/web/cloudflare.config.ts`. Applying a migration changes production data
and requires explicit review and approval.

```bash
cd apps/web
pnpm exec cf auth login
pnpm run db:migrate:remote
```

Migrations are append-only. There is no general rollback command; use a new
corrective migration and document the recovery path when necessary.
