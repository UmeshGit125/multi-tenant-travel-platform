import { defineWorkspace } from "vitest/config";
import { resolve } from "node:path";

const alias = {
  "@wl/config": resolve(__dirname, "packages/config/src/index.ts"),
  "@wl/auth": resolve(__dirname, "packages/auth/src/index.ts"),
  "@wl/db": resolve(__dirname, "packages/db/src/index.ts"),
  "@wl/adapters": resolve(__dirname, "packages/adapters/src/index.ts"),
  "@wl/ui": resolve(__dirname, "packages/ui/src/index.ts"),
};

// Workspace-level config (vitest.workspace.ts): three Vitest projects.
//  unit        - pure functions, no network/DB            (pnpm test:unit)
//  integration - HTTP API tests against a running app     (pnpm test:integration)
//  rls         - real Postgres, P0 tenant isolation gate  (pnpm test:rls)
export default defineWorkspace([
      {
        resolve: { alias },
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts", "scripts/**/*.test.ts", "packages/*/src/**/*.test.ts", "apps/*/src/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          globalSetup: ["tests/integration/global-setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 120_000,
          fileParallelism: false,
        },
      },
      {
        resolve: { alias },
        test: {
          name: "outage",
          include: ["tests/outage/**/*.test.ts"],
          environment: "node",
          globalSetup: ["tests/integration/global-setup.ts"], // starts + warms the app if it is not already up
          testTimeout: 30_000,
          fileParallelism: false,
        },
      },
      {
        resolve: { alias },
        test: {
          name: "rls",
          include: ["packages/db/test/**/*.test.ts"],
          environment: "node",
          testTimeout: 30_000,
          hookTimeout: 120_000,
          fileParallelism: false,
        },
      },
    ]);
