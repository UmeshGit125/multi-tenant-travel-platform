# Backend -> Testing
- B-001 fixed: `can()` now denies actions not in `ACTIONS` for every role.
- Admin API paths use `requireSuperAdmin`: Bearer `ADMIN_API_KEY` OR a session whose role is exactly `super_admin` (an agency_admin session gets 403 even though agency admins hold `tenant:read`).
- Magic link / invite links: `GET /api/dev/outbox` (admin key, non-prod) returns the last 50 mails (`kind`: invite | magic_link | password_reset | domain_live | domain_failed). Mock Vercel: first poll -> verifying, 3rd poll (MOCK_VERCEL_VERIFY_AFTER_POLLS) -> active, or `POST /api/admin/mock/vercel/{domain}/verify` (also runs a poll cycle). Domains whose first label starts with `fail` end `failed`.
- Login rate limit: 5 failed attempts / 15 min per (tenant,email) -> 429 with `retry-after`; also 30/15min per IP. Redis keys `rl:*`. Magic-link requests: 5/15min per email. Signup: 10/hour per IP+tenant.
- Internal host resolver for the edge: `GET /api/internal/host?h=` with `x-internal-secret: $TENANT_HEADER_SECRET` (404 otherwise).
- Dev servers: port 3000 on this machine is another project (PatentOS). Several agents share `apps/web/.next`; concurrent `next build` + `next dev` corrupts it (saw `Cannot find module './580.js'`).
- Do not run `pnpm --filter @wl/db reset` while other agents are testing; `seed` is idempotent and restores demo themes/configs.

## Follow-up fixes (B-002..B-006, dev budget)
- B-003 fixed: `/api/auth/session` returns `null` unless token tenantId+host match the request (platform host: super_admin minted on that host only).
- B-004 fixed: `requestHost()` uses `Host`; `X-Forwarded-Host`/proto only when `TRUST_PROXY_HEADERS=1` or `VERCEL` is set (middleware, session, link building).
- B-002 fixed: PATCH tenant authenticates first (401) then validates.
- B-005/B-008: limiter functions fail open on Redis errors; any Redis/DB connectivity error in a route returns 503 `{error:{code:"service_unavailable"}}` + retry-after; ioredis has retryStrategy/reconnect and offline queue. Command timeout is 5.5s in non-prod (`KV_COMMAND_TIMEOUT_MS`), 3s in prod.
- B-006: `GET /api/tenant/members` -> `{members:[{id,email,name,role,createdAt}], agents:[...]}` (agency_admin); `GET /api/tenant/bookings` -> `{bookings:[{id,reference,module,status,amount,currency,markupRuleId,userId,createdAt}]}` (agent/agency_admin: all tenant; traveler: own only).
- B-007: no booking-creation endpoint exists in Phase 1, so applyMarkup is not wired anywhere yet (bookings table already has markup_rule_id/markup_applied for Phase 2).
- Dev edge resolver budget is already 15s outside production.

## Test-design issue (cause of remaining flakes)
`tenant-resolution.test.ts` "KV outage" does `CLIENT PAUSE 4000 ALL` on the shared Redis while other integration files run in parallel. Every other file's Redis commands stall ~4s; with a 3s timeout they 503 (createTenant, internal host resolver), which shows up as random failures (`domains get 404` because tenant creation failed, `auth ... expected 503`, `__next_error__` page). I raised the dev timeout to 5.5s which cut flakes from ~3 to ~1 per run, but the robust fix is to run that describe in its own serial project/file (or `fileParallelism:false`) or pause only briefly.
