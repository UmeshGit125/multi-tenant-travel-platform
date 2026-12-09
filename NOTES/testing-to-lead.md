# Testing -> Lead / shared-file requests
Root `package.json` is Shared. Please add these scripts (I did not edit it):
  "test:unit": "vitest run --project unit",
  "test:integration": "vitest run --project integration",
  "rules:sync": "node scripts/sync-rules.mjs",
  "rules:check": "node scripts/sync-rules.mjs --check",
  "lint:root": "eslint ."
and devDependencies I added with `pnpm add -w -D`: vitest, @vitest/coverage-v8, eslint, @eslint/js, typescript-eslint, pg, postgres, ioredis, tsx, @types/node, @types/pg (already in package.json by pnpm).
Also: the root `test` script is `turbo run test`; package-level `test` scripts are `echo` stubs. Root unit tests run with `pnpm exec vitest run --project unit` (vitest.workspace.ts).
Per-package `lint` scripts are `echo ok`; real lint is the root flat config: `pnpm exec eslint .`.
