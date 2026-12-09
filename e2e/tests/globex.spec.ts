// Second host (custom domain book.partner-b.localtest.me): its own theme, roles and isolation from acme.
import { test, expect } from "@playwright/test";
import { GLOBEX, ACME, uiLogin, cssVar, type Role } from "../support/helpers";

test("globex home uses its own dark theme and fonts", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("brand-link")).toContainText("Globex Journeys");
  expect(await cssVar(page, "--color-primary")).toBe("#059669");
  expect(await cssVar(page, "--color-bg")).toBe("#0f172a");
  expect(await cssVar(page, "--font-body")).toContain("Georgia");
  expect(await cssVar(page, "--radius")).toBe("2px");
  await expect(page.locator("body")).not.toContainText("Acme");
});

for (const role of ["traveler", "agent", "agency_admin"] as Role[]) {
  test(`globex ${role} signs in on the custom domain`, async ({ page }) => {
    await uiLogin(page, GLOBEX, role, "globex");
    await expect(page.getByTestId("profile-email")).toHaveText(`${role}@globex.test`);
  });
}

test("globex agency admin dashboard shows globex's markup (8.5% flights) not acme's", async ({ page }) => {
  await uiLogin(page, GLOBEX, "agency_admin", "globex");
  await page.goto("/agency");
  await page.getByTestId("tab-markup").click();
  await expect(page.getByTestId("markup-value-0")).toHaveValue("8.5");
  await page.getByTestId("tab-modules").click();
  await expect(page.getByTestId("module-toggle-planner")).toBeChecked();
  await expect(page.getByTestId("module-toggle-trains")).not.toBeChecked();
});

test("acme credentials do not work on globex", async ({ page }) => {
  await page.goto("/login");
  await page.getByTestId("login-email").fill("agency_admin@acme.test");
  await page.getByTestId("login-password").fill("Passw0rd!demo");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("login-error")).toBeVisible();
});

test("globex sitemap/robots name only the custom domain", async ({ request }) => {
  const host = new URL(GLOBEX).host;
  expect(await (await request.get("/robots.txt")).text()).toContain(host);
  const sm = await (await request.get("/sitemap.xml")).text();
  expect(sm).toContain(host); expect(sm).not.toContain(new URL(ACME).host);
});
