# CONTRACTS — shared by Backend, Frontend and Testing agents

Source of truth: `Docs/gautam.md` (the PRD). Read it. This file only fixes interfaces and file ownership so three agents can work in parallel.

## Decisions (from product owner)
- Infra: **local only** — `pnpm infra:up` (Docker (ports: Postgres 5433, Redis 6380, MinIO 9100 — shifted to avoid another local project)). Providers must be swappable via env vars.
- Vercel Domains API: **mock client** behind an interface (`VERCEL_MODE=mock`); real client implemented but untested against live API.
- ORM: **Prisma** (RLS policies and role grants via raw SQL migrations). Auth: **Auth.js** (credentials + email magic link), sessions scoped to tenant host.
- Stack: Next.js App Router, TypeScript strict, pnpm 9, Turborepo, Vitest (unit/integration), Playwright (e2e).
- Package scope: `@wl/*` (`@wl/db`, `@wl/auth`, `@wl/config`, `@wl/ui`, `@wl/adapters`), apps: `@wl/web`.
- Local tenant hosts use `*.platform.localtest.me` (resolves to 127.0.0.1) plus a second "custom" host `book.partner-b.localtest.me`.

## File ownership (do NOT edit files owned by another agent; message via a note in `NOTES/<from>-to-<to>.md`)
| Owner | Paths |
|---|---|
| **Backend** | `packages/db/**`, `packages/auth/**`, `packages/adapters/**`, `apps/web/middleware.ts`, `apps/web/src/server/**` (kv, vercel client, storage, tenant resolution, email, audit, domain job), `apps/web/src/app/api/**` |
| **Frontend** | `packages/ui/**`, `apps/web/src/app/(site)/**` + `apps/web/src/app/[tenant]/**` pages, `apps/web/src/app/admin/**` (Super Admin console), `apps/web/src/app/layout.tsx`, theme rendering, `sitemap.ts`/`robots.ts` route handlers, `apps/web/package.json`, `next.config`, `tsconfig` |
| **Testing/DevOps** | `**/*.test.ts`, `**/*.spec.ts`, `packages/db/test/**`, `e2e/**`, `vitest.config.*`, `playwright.config.ts`, `.github/**`, `CLAUDE.md`, `.cursor/rules/**`, ESLint config + custom lint rules, `scripts/` for CI |
| **Shared (already written, change only via NOTES request)** | `packages/config/**`, root configs, `infra/**`, this file |

## Core contracts
### Tenant resolution (MT-2..5)
- `middleware.ts` reads `Host`, looks up `host:<hostname>` in Redis → JSON `{tenantId, slug, status}`; only `status==="active"` rewrites to `/[tenant]/<path>` (tenant = slug). Unknown/suspended/pending → branded holding page (`/_holding`) with 404/503, never another tenant.
- Passes tenant to server code in header `x-tenant-id` plus `x-tenant-sig` = HMAC-SHA256(tenantId + requestId, `TENANT_HEADER_SECRET`) and `x-request-id`. Server helper `getTenant()` in `apps/web/src/server/tenant.ts` verifies the signature; client-supplied values are stripped/ignored.
- Config cache key `tenantcfg:<tenantId>` (TTL 60s, cleared on save).

### DB (`@wl/db`)
- `withTenant(tenantId, async (tx) => ...)` — only way for app code to query; opens a transaction, `SELECT set_config('app.tenant_id', $1, true)`. App role has no BYPASSRLS. `withAdmin(actor, async (tx)=>...)` = separate audited super-admin path (writes `audit_log`).
- Tables: `tenants, tenant_domains, tenant_config, users, memberships, markup_rules, bookings(stub), audit_log`. Every tenant-owned table: `tenant_id NOT NULL`, RLS enabled+forced, policy `tenant_id = current_setting('app.tenant_id', true)::uuid`, index `(tenant_id, …)`.
- Seed: `pnpm --filter @wl/db seed` → two tenants (`acme` on `acme.platform.localtest.me`, `globex` on `book.partner-b.localtest.me`) with users in all four roles (password `Passw0rd!demo`, emails `<role>@<slug>.test`), markup rules, module toggles, different themes.

### Config (`@wl/config`) — already written: `tenantConfigSchema` (Zod, versioned), `Role`, `Action`, `ModuleKey`.

### Auth (`@wl/auth`)
- `can(user, action, resource)` pure function; roles `super_admin | agency_admin | agent | traveler`. Session cookie name `wl_session`, host-only cookie (no Domain attr), JWT/session includes `tenantId` and `host`; reject if request host/tenant differs.

### Admin API (Super Admin only; header `Authorization: Bearer $ADMIN_API_KEY` or super_admin session)
| Method/Path | Behaviour |
|---|---|
| `POST /api/admin/tenants` | OB-1: create tenant + default config + subdomain + first Agency Admin invite. Body `{name, slug, adminEmail}` → 201 `{tenant, subdomain}` (invite token is emailed only, never returned) |
| `POST /api/admin/tenants/{id}/domains` | body `{domain}` → 201 `{domain, status:"pending_dns", dnsRecords:[{type,name,value}]}` |
| `GET /api/admin/tenants/{id}/domains` / `GET .../domains/{domain}` | status `pending_dns→verifying→active/failed` |
| `DELETE /api/admin/tenants/{id}/domains/{domain}` | remove from Vercel client + KV |
| `POST /api/admin/jobs/domains/poll` | runs one poll cycle (cron hits it); writes `host:<domain>` to KV only when active. Mock Vercel: domain becomes active after N polls or when `POST /api/admin/mock/vercel/{domain}/verify` is called |
| `PATCH /api/admin/tenants/{id}` | suspend/activate, edit config (Zod-validated, contrast check on colors, bumps version, clears KV cache) |
| `GET /api/admin/audit-logs` | read audit log |
| `POST /api/tenant/assets` | (Agency Admin of own tenant) multipart upload → type/size check, resize images, store at `tenants/<tenantId>/…`, return CDN URL |
| `GET /api/tenant/config` / `PATCH /api/tenant/config` | Agency Admin edits own branding/markup/modules |
| Auth: `POST /api/auth/*` via Auth.js, plus `POST /api/auth/signup` (traveler), `POST /api/tenant/invites`, `POST /api/auth/accept-invite` |
| `GET /api/health` | `{ok:true, tenantId?}` |
- Errors: JSON `{error:{code,message}}`; 401/403/404/422/429. Login rate limit via Redis.

### Frontend routes
- `/[tenant]/` branded home (theme CSS variables from config, logo, fonts, nav hides disabled modules), `/[tenant]/flights|trains|planner` → 404 when module off, `/[tenant]/login`, `/signup`, `/account`, `/agency` (Agency Admin dashboard: branding, markup, modules, invites, asset upload), `/[tenant]/sitemap.xml`, `/[tenant]/robots.txt` (use the real hostname), `/[tenant]/terms|privacy`.
- `/admin/**` Super Admin console (tenants list/create/suspend, domains + status, audit log). Calls the Admin API only.
- `packages/ui` components read CSS variables only (`var(--color-primary)` …) — no hex colors.
- Token names: `--color-primary, --color-secondary, --color-accent, --color-bg, --color-text, --font-body, --font-heading, --radius`.

### Test expectations (Testing agent)
Unit (auth `can`, config schema, signature, markup math, contrast), integration (RLS suite against real Postgres: tenant A cannot read/update/delete B's bookings, markups, users → 0 rows; no-tenant-set → 0 rows; app role lacks BYPASSRLS; Admin API with mock Vercel; storage isolation; rate limit; cookie scoping), e2e Playwright (two hosts show different themes, unknown host never leaks, module toggle 404, sitemap/robots per host, login flow, role access, admin console). Tests that depend on code not yet written should be written against this contract, then run and fixed as the other agents land code. Report real failures to the owning agent via `NOTES/`.
