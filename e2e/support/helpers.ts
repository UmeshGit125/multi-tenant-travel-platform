import { expect, type Page, type BrowserContext } from "@playwright/test";

export const PORT = Number(process.env.WEB_PORT ?? 3100);
export const ROOT = process.env.PLATFORM_ROOT_DOMAIN ?? "platform.localtest.me";
export const ACME = `http://acme.${ROOT}:${PORT}`;
export const GLOBEX = `http://book.partner-b.localtest.me:${PORT}`;
export const PLATFORM = `http://${ROOT}:${PORT}`;
export const ADMIN_KEY = process.env.ADMIN_API_KEY ?? "dev-admin-key";
export const PASSWORD = "Passw0rd!demo";
export type Role = "super_admin" | "agency_admin" | "agent" | "traveler";

/** Sign in through the real login form (testids from NOTES/frontend-testids.md). */
export async function uiLogin(page: Page, origin: string, role: Role, slug = origin === GLOBEX ? "globex" : "acme") {
  await page.goto(`${origin}/login`);
  await page.getByTestId("login-email").fill(`${role}@${slug}.test`);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
  await page.waitForURL(`${origin}/account`, { timeout: 30_000 });
}

export async function cssVar(page: Page, name: string): Promise<string> {
  return page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
}

export async function adminLogin(page: Page) {
  await page.goto(`${PLATFORM}/admin`);
  await page.getByTestId("admin-key").fill(ADMIN_KEY);
  await page.getByTestId("admin-login-submit").click();
  await expect(page.getByTestId("admin-console")).toBeVisible();
}

/** Direct API helper (Admin API) for setup/cleanup. */
export async function adminApi(ctx: BrowserContext["request"], method: string, path: string, data?: unknown) {
  return ctx.fetch(`${ACME}${path}`, { method, data, headers: { authorization: `Bearer ${ADMIN_KEY}`, "content-type": "application/json" } });
}
