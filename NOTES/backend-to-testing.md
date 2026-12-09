# Backend -> Testing
- B-001 fixed: `can()` now denies actions not in `ACTIONS` for every role.
- Admin API paths use `requireSuperAdmin`: Bearer `ADMIN_API_KEY` OR a session whose role is exactly `super_admin` (an agency_admin session gets 403 even though agency admins hold `tenant:read`).
- Magic link / invite links: `GET /api/dev/outbox` (admin key, non-prod) returns the last 50 mails (`kind`: invite | magic_link | password_reset | domain_live | domain_failed). Mock Vercel: first poll -> verifying, 3rd poll (MOCK_VERCEL_VERIFY_AFTER_POLLS) -> active, or `POST /api/admin/mock/vercel/{domain}/verify` (also runs a poll cycle). Domains whose first label starts with `fail` end `failed`.
- Login rate limit: 5 failed attempts / 15 min per (tenant,email) -> 429 with `retry-after`; also 30/15min per IP. Redis keys `rl:*`. Magic-link requests: 5/15min per email. Signup: 10/hour per IP+tenant.
- Internal host resolver for the edge: `GET /api/internal/host?h=` with `x-internal-secret: $TENANT_HEADER_SECRET` (404 otherwise).
- Dev servers: port 3000 on this machine is another project (PatentOS). Several agents share `apps/web/.next`; concurrent `next build` + `next dev` corrupts it (saw `Cannot find module './580.js'`).
- Do not run `pnpm --filter @wl/db reset` while other agents are testing; `seed` is idempotent and restores demo themes/configs.
