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
| [docs/current-status.md](docs/current-status.md) | Current implementation state and maintainer handoff notes |
| [packages/db/README.md](packages/db/README.md) | D1 migrations and current database tables |
| [docs/superpowers/plans/2026-12-17-deployment-and-community-auth.md](docs/superpowers/plans/2026-12-17-deployment-and-community-auth.md) | Historical deployment, Google SSO, AI quota, and launch record |
| [docs/superpowers/plans/2026-12-17-attribute-rescan-and-batch-collect.md](docs/superpowers/plans/2026-12-17-attribute-rescan-and-batch-collect.md) | Founder attribute backfill and local batch collect |
| [spec.md](spec.md) | Product vision and MVP specification |

Agent and contributor guidance: [AGENTS.md](AGENTS.md), [CLAUDE.md](CLAUDE.md),
and [CONTRIBUTING.md](CONTRIBUTING.md). Read `AGENTS.md` before making changes.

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

### Founder tools

Fill-missing fonts and categories only (boxes stay). Plan: [attribute rescan and batch collect](docs/superpowers/plans/2026-12-17-attribute-rescan-and-batch-collect.md). Production needs `TYPESCENE_SESSION` or `--cookie` with the founder `__Host-session`.

Copy the cookie after Google login on `https://typescene.monsoonclub.co/collect`: DevTools → Application → Cookies → `__Host-session`. The CLI sends that cookie plus `Origin`. Do not commit the cookie.

```bash
# Attribute backfill (fill missing fonts/categories; keeps boxes)
cd apps/web
pnpm run rescan -- --origin http://localhost:5173 --dry-run
pnpm run rescan -- --origin http://localhost:5173

# Batch collect: identify on production, upload hidden drafts, review on the edit URL
TYPESCENE_SESSION='__Host-session=...' \
pnpm run batch-collect -- --identify --dir ../../inbox
TYPESCENE_SESSION='__Host-session=...' \
pnpm run batch-collect -- --publish --dir ../../inbox
# each draft prints https://typescene.monsoonclub.co/collect?edit=<id>
# uploaded drafts move to done/; sign in as the same founder account, Save to keep draft, Publish to make it public
```
