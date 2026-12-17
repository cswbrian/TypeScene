# 字景 / TypeScene

A community-powered visual archive of Chinese typography found in everyday environments.

**Tagline:** Every character has a story.

## Repo Layout

```
apps/web/        # Next.js (vinext) app targeting Cloudflare Workers + D1 + R2
packages/db/     # Cloudflare D1 SQL migrations and schema docs
docs/            # Architecture reference, specs, and implementation plans
spec.md          # Product & MVP specification
```

## Documentation

| Document | Purpose |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | Current system architecture, caching, media delivery, and cost/security design |
| [packages/db/README.md](packages/db/README.md) | D1 migrations and current database tables |
| [docs/superpowers/plans/2026-12-17-deployment-and-community-auth.md](docs/superpowers/plans/2026-12-17-deployment-and-community-auth.md) | Active deployment, Google SSO, AI quota, and launch plan |
| [spec.md](spec.md) | Product vision and MVP specification |

## Local Development

```bash
cd apps/web
pnpm install
pnpm run db:migrate:local
pnpm run dev
```

Copy `apps/web/.dev.vars.example` to `apps/web/.dev.vars` and set `OPENROUTER_API_KEY` to enable AI character-box suggestions in `/collect`.

### Common Commands (`apps/web`)

```bash
pnpm run dev       # Local Vite + Miniflare dev server (http://localhost:5173)
pnpm run test      # Unit tests (media, collect boxes/cities/metadata, auth)
pnpm exec tsc --noEmit
pnpm run build     # Production Cloudflare Worker bundle
```
