import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.WEB_PORT ?? 3100);
const ROOT = process.env.PLATFORM_ROOT_DOMAIN ?? "platform.localtest.me";
export const HOSTS = {
  acme: `http://acme.${ROOT}:${PORT}`,
  globex: `http://book.partner-b.localtest.me:${PORT}`,
};

// *.localtest.me normally resolves to 127.0.0.1 through public DNS; force it so tests run offline.
const resolverRule = `MAP *.localtest.me 127.0.0.1`;
const use = { ...devices["Desktop Chrome"], launchOptions: { args: [`--host-resolver-rules=${resolverRule}`] }, trace: "retain-on-failure" as const, screenshot: "only-on-failure" as const };

export default defineConfig({
  testDir: "./tests",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // tests mutate shared seeded tenants (config, modules)
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }], ["json", { outputFile: "test-results/results.json" }]],
  globalSetup: "./support/global-setup.ts",
  projects: [
    // Host-specific projects: baseURL is the tenant host. Most specs use absolute URLs for both hosts.
    { name: "acme", use: { ...use, baseURL: HOSTS.acme }, testIgnore: /globex\.spec\.ts/ },
    { name: "globex", use: { ...use, baseURL: HOSTS.globex }, testMatch: /globex\.spec\.ts/ },
  ],
  webServer: {
    command: "pnpm exec tsx support/start-web.ts",
    url: `${HOSTS.acme}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: "pipe",
    env: { PORT: String(PORT), WEB_PORT: String(PORT) },
  },
});
