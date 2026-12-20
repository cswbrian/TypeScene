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

Uses the placeholder D1 id in `apps/web/cloudflare.config.ts` (`00000000-0000-4000-8000-000000000001`) with local Miniflare state under `apps/web/.cloudflare/`.

## Remote Apply (once Cloudflare D1 is provisioned)

```bash
cd apps/web
pnpm exec cf auth login
pnpm exec cf d1 create typescene          # copy UUID into cloudflare.config.ts
pnpm exec cf r2 bucket create typescene-images
NODE_OPTIONS='--experimental-strip-types' pnpm exec cf d1 migrations apply <UUID> --dir ../../packages/db/migrations
```
