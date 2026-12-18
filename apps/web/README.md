# 字景 / TypeScene — Web App

Next.js App Router on Cloudflare Workers via [vinext](https://github.com/cloudflare/vinext).

## Bindings (`cloudflare.config.ts`)

| Binding | Resource | Purpose |
| --- | --- | --- |
| `DB` | D1 `typescene` | Photos, glyphs, occurrences, users |
| `IMAGES` | R2 `typescene-images` | Originals, thumbs, crops |
| `ASSETS` | Workers static assets | Built client assets |

Optional env vars:
- `MEDIA_BASE_URL` — Public R2 custom domain (e.g. `https://media.typescene.monsoonclub.co`); defaults to `/api/media/*` when unset.

Schema & migrations: [`packages/db/README.md`](../../packages/db/README.md).

## Local Development

```bash
cd apps/web
pnpm install
pnpm approve-builds   # allow workerd build scripts if pnpm asks
pnpm run db:migrate:local
pnpm run dev
```

Health check: [http://localhost:5173/api/health](http://localhost:5173/api/health)

## Tests & Build

```bash
pnpm run test
pnpm exec tsc --noEmit
pnpm run build
```

## Founder tools

Fill-missing fonts and categories only (boxes stay). Review `*.typescene.json` before publish. Plan: [attribute rescan and batch collect](../../docs/superpowers/plans/2026-12-17-attribute-rescan-and-batch-collect.md). Production needs `TYPESCENE_SESSION` or `--cookie` with the founder `__Host-session`.

```bash
# Attribute backfill (fill missing fonts/categories; keeps boxes)
pnpm run rescan -- --origin http://localhost:5173 --dry-run
pnpm run rescan -- --origin http://localhost:5173

# Batch collect local photos (identify → review sidecar → publish)
pnpm run batch-collect -- --identify --dir ../../inbox --origin http://localhost:5173
# edit *.typescene.json then:
pnpm run batch-collect -- --publish --dir ../../inbox --origin http://localhost:5173
# published and duplicate files move to ../../done
```

## Remote Deployment (Cloudflare)

See [`docs/superpowers/plans/2026-12-17-deployment-and-community-auth.md`](../../docs/superpowers/plans/2026-12-17-deployment-and-community-auth.md) for the full production provisioning, auth, and deployment checklist.
