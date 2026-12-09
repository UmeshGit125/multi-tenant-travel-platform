<!-- GENERATED from rules/RULES.md by scripts/sync-rules.mjs - do not edit; edit the source and run `node scripts/sync-rules.mjs`. -->
# CLAUDE.md (packages/auth)

See the root CLAUDE.md for the full rules. Package notes:

## @wl/auth
`can(user, action, resource)` is pure and the only authorization check. Cookie `wl_session` is host-only; verify `tenantId` and `host`.
