import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";
import wl from "./scripts/eslint-plugin-wl/index.mjs";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/.next/**", "**/dist/**", "**/.turbo/**", "**/coverage/**", "e2e/playwright-report/**", "e2e/test-results/**", "tests/lint-fixtures/**", "**/*.d.ts", "**/*.css"] },
  { languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { wl },
    rules: {
      // AI-5: `any` allowed only with a comment (replaces the blanket ban)
      "@typescript-eslint/no-explicit-any": "off",
      "wl/any-needs-comment": "error",
      "wl/no-raw-db-client": "error",
      "wl/no-tenant-from-request": "error",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  // raw DB client allowed only inside the db package and its tests, and test infra
  { files: ["packages/db/**", "tests/**", "scripts/**", "e2e/**", "**/*.test.ts", "**/*.spec.ts"], rules: { "wl/no-raw-db-client": "off" } },
  { files: ["packages/ui/**/*.{ts,tsx,js,jsx}"], ignores: ["**/*.test.*"], rules: { "wl/no-hex-colors": "error" } },
  { files: ["tests/**", "e2e/**", "**/*.test.ts", "**/*.spec.ts", "packages/db/test/**"], rules: { "wl/no-tenant-from-request": "off", "wl/any-needs-comment": "off" } },
);
