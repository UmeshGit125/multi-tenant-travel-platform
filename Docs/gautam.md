# PRD — White-Label Travel Platform, Phase 1: Core Platform Foundation

Dec 9, 2026 · Gautam

## Summary

Phase 1 builds a new multi-tenant travel platform from scratch on Next.js and Vercel. Nothing is carried over from an existing system. When it is done, one deployment will serve any number of partner brands on their own domains, with each partner's data kept separate. Phase 1 ships no booking products. It builds the base that Flights, Trains and the AI Travel Planner will be built on.

| Field | Value |
| --- | --- |
| Product | White-label travel platform (B2B2C) |
| Phase | 1 of N: core platform foundation |
| Status | Draft for review |
| Stack | Next.js (App Router), Vercel, PostgreSQL, Redis/KV, Turborepo + pnpm |
| Starting point | Greenfield: new repo, new database, no legacy data or URLs |
| Followed by | Phase 2: Flights, Trains and AI Travel Planner modules |

Phase 1 is complete when all six deliverables in this document pass their acceptance criteria. The deliverables are:

1. Dev, Staging and Prod pipelines live on Vercel
2. Two test partner domains showing different themes from one deployment
3. An Admin API that adds custom domains and SSL certificates automatically
4. Tenant-isolated database and auth, verified by tests
5. Tenant onboarding flow and launch base: asset storage and CDN, per-tenant SEO, and seed data
6. AI coding rules (CLAUDE.md and .cursor/rules) committed to the repo

## Problem and opportunity

Travel agencies and brands want to sell travel under their own name, but building and running a booking site is costly and slow for each of them. A white-label platform lets one product serve many partners: each gets its own domain, branding and pricing, while we run one codebase.

The hard part is the base, not the booking screens. If partner routing, data isolation, roles and theming are not built in from day one, every later module (Flights, Trains, AI Planner) repeats that work and adds leak risk. Phase 1 builds that base first, so each later module gets it for free.

**Why start this way**

- Starting from scratch lets us design multi-tenancy into the database and routing, rather than bolting it on later.
- Partner onboarding must be an API call from the start, or it becomes a manual bottleneck as partners grow.
- A leak of one agency's bookings or markups to another partner would be a trust and compliance incident.
- AI coding agents will write much of the code. Rules and checks in the repo from the first commit keep that code tenant-safe.

**Facts still to confirm**

- [ ] Number of launch partners and their target go-live dates
- [ ] Markets and currencies at launch (decides data residency and pricing rules)
- [ ] Payment providers to support in Phase 2

## Goals, non-goals and success metrics

**Goals**

1. One codebase and one deployment serve every partner, on subdomains and custom domains.
2. Adding a partner is an API call: no code change, no redeploy and no manual DNS or SSL work on our side.
3. Tenant data isolation is enforced by the database, not only by application code.
4. Each partner site is launch-ready from day one: its own assets on a CDN, its own SEO files and a working demo with seed data.
5. Humans and AI agents can ship safely: every PR gets a preview, type checks and lint, and the repo carries tenant rules.

**Non-goals for Phase 1**

- Flights, Trains or AI Travel Planner features (only their module toggles and adapter package stubs)
- Importing data, users or URLs from any existing system
- Live payment processing
- Partner self-serve sign-up or billing
- Native mobile apps

**Success metrics** (proposed targets, to agree in review)

| Metric | Target | How measured |
| --- | --- | --- |
| Tenant resolution at the edge | p95 under 50 ms | Middleware timing logs |
| Custom domain live with SSL after API call | Under 10 min once partner DNS is correct | Domain job logs |
| Cross-tenant data access in tests | 0 rows returned | Automated RLS test suite in CI |
| PRs with a preview deployment | 100% | Vercel and GitHub checks |
| Builds failing type or lint checks that merge | 0 | Branch protection |
| New tenant from API call to branded demo site | Under 15 min | Onboarding script timing |
| New partner theme with no code change | Yes, for both test domains | Demo at Phase 1 sign-off |

## Personas and roles

Four roles cover Phase 1. Only the Super Admin works across tenants; every other role is limited to a single tenant.

| Role | Who | Scope | Key permissions in Phase 1 |
| --- | --- | --- | --- |
| Super Admin | Platform operations team | All tenants | Create and suspend tenants, add domains, edit any tenant config, read audit logs |
| Agency Admin | Partner's owner or manager | One tenant | Edit own branding, markup rules and module toggles; invite and remove agents |
| Agent | Partner's booking staff | One tenant | Search and book for travelers; see own tenant's bookings only |
| Traveler | End customer of a partner | One tenant, own data | Sign up, sign in, see own profile and bookings |

**Rules**

- A user belongs to one tenant per membership. The same email can join two tenants as two separate memberships.
- A Super Admin action on a tenant is written to the audit log with the actor, tenant, action and time.
- Roles are checked on the server for every request. Hiding a button in the UI is not access control.

## Scope and target architecture

Phase 1 has four epics on one Next.js deployment: routing, data and auth, onboarding and launch base, and developer workflow. The edge middleware is the key part: it picks the tenant for every request before the app renders a page.

```mermaid
flowchart LR
    B["Traveler browser<br/>partner.platform.com<br/>book.partner.com"] --> E["Edge middleware<br/>Host to tenant ID<br/>URL stays the same"]
    E --> A["Next.js app<br/>Tenant theme tokens<br/>RBAC check on server"]
    A --> P["PostgreSQL<br/>RLS by tenant_id<br/>one DB, all tenants"]
    E <-->|lookup| K["Redis / KV<br/>host to tenant map<br/>cached tenant config"]
    B -->|media| C["Media CDN<br/>tenant logos, images<br/>object storage"]
    AD["Admin API<br/>add domain, poll SSL<br/>Super Admin only"] --> V["Vercel Domains<br/>verifies domain<br/>issues SSL cert"]
    AD --> K
```

The middleware reads the hostname, looks up the tenant in KV and passes the tenant ID to the app. The app sets that ID on each database transaction, so RLS limits every query to one tenant. The Admin API adds domains through Vercel and writes them to KV only once SSL is active.

## Epic 1: Multi-tenant and white-label routing

Every request finds its tenant from the hostname at the edge, before any page renders. The URL the traveler sees never changes.

| ID | Requirement | Priority |
| --- | --- | --- |
| MT-1 | One Next.js app serves tenant subdomains (`partner.platform.com`) and custom domains (`book.partner.com`). | P0 |
| MT-2 | Edge middleware reads the `Host` header, resolves the tenant and rewrites the request to `/[tenant]/…` internally. The browser URL stays the same. | P0 |
| MT-3 | The hostname-to-tenant map lives in Redis/KV (for example Vercel KV or Upstash). The lookup takes one KV read, with a short in-memory cache at the edge. | P0 |
| MT-4 | A hostname that is unknown, suspended or still pending verification gets a branded holding page or a 404. It never falls back to another tenant. | P0 |
| MT-5 | The resolved tenant ID is passed to server code in a signed request header or context. It is never trusted from the client. | P0 |
| MT-6 | Admin API: `POST /api/admin/tenants/{id}/domains` adds a domain through the Vercel Domains API and returns the DNS records the partner must set. | P0 |
| MT-7 | A background job polls domain verification and SSL issuance. It updates status (`pending_dns` → `verifying` → `active` / `failed`) and writes the hostname to KV only when the domain is active. | P0 |
| MT-8 | Admin API also supports `GET` (status) and `DELETE` (remove domain from Vercel and KV). | P1 |
| MT-9 | Wildcard `*.platform.com` is set up once, so new subdomains work with no Vercel call. | P0 |
| MT-10 | Partners get an email when their domain goes live or fails verification. | P2 |

**Domain onboarding flow**

1. A Super Admin, or an internal tool, calls the Admin API with the tenant ID and the domain.
2. The platform adds the domain to the Vercel project and saves it as `pending_dns`.
3. The API returns the CNAME or A record the partner must create.
4. The job checks Vercel until the domain is verified and the certificate is issued.
5. The platform writes `hostname → tenant_id` to KV, and the domain serves the partner's brand.

**Acceptance criteria**

- Two test tenants on two hostnames show different logos, colors and fonts from the same deployment ID.
- A brand-new custom domain goes live with HTTPS through the API alone, with no dashboard step.
- An unknown hostname never shows another tenant's content.

## Epic 2: Database, auth and theme engine

PostgreSQL Row-Level Security (RLS) is the last line of defence. A query that forgets a tenant filter must still return only the current tenant's rows.

**Database and isolation**

| ID | Requirement | Priority |
| --- | --- | --- |
| DB-1 | Managed PostgreSQL (for example Neon, Supabase or AWS RDS) with Dev, Staging and Prod databases. | P0 |
| DB-2 | Every tenant-owned table has a non-null `tenant_id` and an RLS policy of the form `tenant_id = current_setting('app.tenant_id')`. | P0 |
| DB-3 | The app connects as a role without `BYPASSRLS`. Each transaction sets `app.tenant_id` from the resolved tenant. | P0 |
| DB-4 | Super Admin access uses a separate audited path, not the app's normal role. | P0 |
| DB-5 | Schema and migrations live in `packages/db` (Drizzle or Prisma). Migrations run in CI against Staging before Prod. | P0 |
| DB-6 | A CI test suite logs in as tenant A and tries to read, update and delete tenant B's bookings, markups and users. It must get 0 rows every time. | P0 |
| DB-7 | Tenant-scoped indexes (`tenant_id` first) on high-traffic tables. | P1 |

Core Phase 1 tables: `tenants`, `tenant_domains`, `tenant_config`, `users`, `memberships` (user, tenant, role), `markup_rules`, `bookings` (stub), `audit_log`.

**Auth and RBAC**

| ID | Requirement | Priority |
| --- | --- | --- |
| AU-1 | Email/password and magic-link sign-in, with sessions scoped to the tenant hostname (a cookie on one partner's domain is not valid on another's). | P0 |
| AU-2 | Four roles from the Personas section, checked by one shared `can(user, action, resource)` helper on the server. | P0 |
| AU-3 | Agency Admins invite Agents by email to their own tenant only. | P1 |
| AU-4 | Google sign-in per tenant, if the partner turns it on. | P2 |
| AU-5 | Password hashing, rate limits on login, and audit entries for role changes. | P0 |

**Theme and tenant config**

| ID | Requirement | Priority |
| --- | --- | --- |
| TH-1 | Each tenant config holds logo, favicon, colors, fonts, email sender domain, markup rules and module toggles (Flights, Trains, AI Planner). | P0 |
| TH-2 | Config is versioned JSON, checked against a schema (for example Zod) on save. | P0 |
| TH-3 | Branding becomes CSS variables (design tokens) at render time. Shared UI components read tokens only and never hard-code brand colors. | P0 |
| TH-4 | Config is cached in KV and cleared on save, so a change shows within 60 seconds. | P1 |
| TH-5 | A module turned off returns 404 on its routes and is hidden from navigation. | P0 |
| TH-6 | Markup rules support percentage and fixed amounts, by module, with the rule used stored on each booking. | P1 |

**Acceptance criteria**

- The RLS test suite passes in CI and blocks merge on failure.
- A tenant-B session cookie is rejected on tenant A's domain.
- Changing a tenant's primary color updates its site with no deploy.

## Epic 3: Tenant onboarding and launch base

Epic 3 makes a new partner site complete on day one: its assets load from a CDN, search engines can index it, and it shows working demo content.

| ID | Requirement | Priority |
| --- | --- | --- |
| OB-1 | One onboarding call (or script) creates a tenant, its default config, a subdomain and its first Agency Admin invite. | P0 |
| OB-2 | Asset upload for logos, favicons, hero images and fonts to object storage (for example S3 or Cloudflare R2), stored under a per-tenant path and served through a CDN. | P0 |
| OB-3 | Uploads are checked for type and size, and images are resized for web delivery. | P1 |
| OB-4 | Each tenant gets its own `sitemap.xml`, `robots.txt`, canonical URLs and default meta tags, served for its own hostname. | P0 |
| OB-5 | Seed script creates two demo tenants with sample users in all four roles, markup rules and module toggles, for Dev, Staging and previews. | P0 |
| OB-6 | Transactional email templates (invite, password reset, sign-in link) use the tenant's branding and sender name. | P1 |
| OB-7 | Product analytics and error tracking tagged by tenant from the first release. | P1 |
| OB-8 | Legal pages (terms, privacy) are configurable per tenant, with a platform default. | P2 |

**Acceptance criteria**

- A new tenant goes from API call to a branded site with demo content in under 15 minutes.
- Tenant assets load from the CDN, and one tenant cannot list or read another's files.
- Each test domain serves its own sitemap and robots.txt with its own hostname.

## Epic 4: AI-assisted development and CI/CD

The repo layout and its rule files make the safe way to write code the easy way, for people and for AI agents alike. CI then checks every PR.

**Monorepo layout** (Turborepo + pnpm)

| Package | Holds |
| --- | --- |
| `apps/web` | The Next.js app: middleware, routes, pages |
| `apps/admin` | Super Admin console (can start as routes inside `apps/web`) |
| `packages/ui` | Shared white-label components that use design tokens only |
| `packages/config` | Tenant config schema, token types, shared TS/ESLint config |
| `packages/db` | Schema, migrations, RLS policies, tenant-scoped DB client |
| `packages/auth` | Sessions, RBAC `can()` helper |
| `packages/adapters` | Interfaces and stubs for travel supply APIs (Flights, Trains) |

**Requirements**

| ID | Requirement | Priority |
| --- | --- | --- |
| AI-1 | `CLAUDE.md` at the root, and in each package where needed, states the tenant rules, commands, layout and banned patterns. | P0 |
| AI-2 | `.cursor/rules` carries the same rules, kept in sync from one source file. | P0 |
| AI-3 | Rules include: always use the tenant-scoped DB client; never read tenant ID from the request body or query; never hard-code colors, fonts or logos; every new table has `tenant_id` and an RLS policy; every new route checks `can()`. | P0 |
| AI-4 | Lint rules enforce what they can: ban the raw DB client outside `packages/db`, and ban hex colors in `packages/ui`. | P1 |
| AI-5 | TypeScript `strict: true` across the repo; `any` allowed only with a comment. | P0 |
| CI-1 | Vercel Preview Deployment on every PR, using Staging services and a preview tenant. | P0 |
| CI-2 | GitHub Actions run type check, lint, unit tests and the RLS suite. Branch protection blocks merge on failure. | P0 |
| CI-3 | Three environments: Dev (preview), Staging (`main`), Prod (release tag or promote). Each has its own secrets, DB and KV. | P0 |
| CI-4 | Turborepo remote caching so unchanged packages skip work. | P1 |
| CI-5 | A PR template asks: does this touch tenant data, and how was isolation tested? | P1 |

**Acceptance criteria**

- Opening a PR creates a working preview URL within one CI run.
- A test PR that queries without a tenant filter fails lint or the RLS suite.
- An AI agent given only the repo can add a tenant-scoped table that passes CI on its first try, in a recorded test.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Performance | Tenant lookup at the edge adds under 50 ms at p95. Branded home page LCP under 2.5 s on 4G. |
| Availability | 99.9% monthly for Prod routing and auth. A KV outage serves the last cached config rather than failing open to another tenant. |
| Security | Tenant isolation enforced in the database (RLS). Secrets live only in Vercel env vars. OWASP Top 10 review before Phase 1 sign-off. |
| Privacy | Personal data is stored per tenant and can be exported or deleted per user. Data residency to be confirmed per partner market. |
| Scale | Design for 500+ tenants and 1,000+ custom domains without a code change. Check the Vercel plan's domain limits. |
| Observability | Structured logs and traces carry `tenant_id` and `request_id`. Error tracking (for example Sentry) is tagged by tenant. |
| Accessibility | Shared UI meets WCAG 2.1 AA. Theme tokens are checked for text contrast on save. |
| SEO | Each tenant has its own sitemap, robots.txt and canonical URLs, served for its own hostname. |

## Deliverables and acceptance

Phase 1 is signed off when each item below passes its check in a live demo on Staging.

- [ ] **Repo and Vercel Dev/Staging/Prod pipeline live**
  A PR creates a preview; merging to `main` deploys Staging; a release promotes to Prod. Type, lint and test checks block merge.
- [ ] **Two test white-label domains, distinct themes, one deployment**
  One subdomain and one custom domain show different logos, colors, fonts and module toggles. Both report the same Vercel deployment ID.
- [ ] **Admin API for custom domain and SSL setup**
  A new domain goes from API call to HTTPS with the correct brand, with no manual step in the Vercel dashboard.
- [ ] **Isolated DB and auth scaffold verified**
  The RLS suite passes in CI with 0 cross-tenant rows. Sessions do not carry across tenant domains. All four roles work.
- [ ] **Tenant onboarding and launch base**
  One call creates a branded tenant with seed data. Assets are served from the CDN, and each domain has its own sitemap and robots.txt.
- [ ] **AI dev rules configured in the repo**
  `CLAUDE.md` and `.cursor/rules` are committed, and lint enforces the rules it can. The recorded AI-agent test passes.

## Milestones and timeline

The proposed plan takes 10 weeks in four phases, and each phase ends at a gate. The estimate assumes one squad working full time on Phase 1. Team size and calendar dates are still to be confirmed.

| Phase | Weeks | Work | Gate |
| --- | --- | --- | --- |
| Foundation | 1–2 | Monorepo + pnpm; Vercel Dev/Staging/Prod; CI checks and previews; CLAUDE.md v1; root domain + wildcard | Pipeline live |
| Tenancy core | 3–5 | Edge middleware + KV; Postgres + RLS; auth and RBAC; RLS test suite; asset storage + CDN | RLS suite green |
| Brands + domains | 6–8 | Theme engine and tokens; Admin domain API; two test domains; onboarding + seed data; per-tenant SEO files | Two domains live |
| Harden + sign-off | 9–10 | Load and security checks; AI agent test; docs and runbooks; Staging demo | Phase 1 sign-off |

Repo, pipeline and AI rules come first, so every later commit lands with checks and previews. Tenant onboarding and seed data come after isolation is proven, so demo tenants are built on the final data model. A phase starts only once the gate before it has passed.

## Risks, dependencies and open questions

| Risk | Impact | Mitigation |
| --- | --- | --- |
| A code path bypasses RLS (a superuser connection, a raw query) | Cross-tenant data leak | App role without `BYPASSRLS`; lint bans the raw client; RLS suite in CI |
| Vercel plan limits on custom domains or edge requests | Onboarding blocked at scale | Confirm plan limits before build; budget for Enterprise if needed |
| Partners set DNS wrongly or slowly | Domains stuck in `pending_dns` | Clear DNS instructions in the API response; status alerts; support runbook |
| Over-building the base before any partner uses it | Delay to Phase 2 revenue | Hold scope to the six deliverables; P2 items move to later phases |
| Data model choices made too early (bookings, pricing) | Costly schema changes in Phase 2 | Keep booking tables as stubs; review the model with Phase 2 supplier APIs in hand |
| AI agents ignore rule files | Unsafe code merged | Rules backed by lint and CI, not trust; human review on tenant-data PRs |

**Dependencies**

- Vercel account and plan with the Domains API and wildcard domains
- A managed Postgres, Redis/KV and object storage provider chosen and contracted
- The platform root domain (for `*.platform.com`) registered and its DNS under our control
- Two test partner brands (assets) and one test custom domain we control

**Open questions**

- [ ] Which Postgres provider: Neon, Supabase or RDS? This also settles whether we use Supabase Auth or a library such as Auth.js / Better Auth.
- [ ] Will partners also send email from their own domain (SPF/DKIM per tenant) in Phase 1, or later?
- [ ] Is one Postgres for all tenants acceptable, or do some partners require a separate database or region?
- [ ] Are markup rules set only by Agency Admins, or can the platform set a floor?
- [ ] What is the platform's own root domain and brand name?
- [ ] Is there a target date for the first live partner?
