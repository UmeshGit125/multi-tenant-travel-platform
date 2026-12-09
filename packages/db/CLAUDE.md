<!-- GENERATED from rules/RULES.md by scripts/sync-rules.mjs - do not edit; edit the source and run `node scripts/sync-rules.mjs`. -->
# CLAUDE.md (packages/db)

See the root CLAUDE.md for the full rules. Package notes:

## @wl/db
Only package allowed to touch the raw client. Export `withTenant`/`withAdmin` only. New table => migration with RLS + FORCE + policy + grants, and RLS suite coverage.
