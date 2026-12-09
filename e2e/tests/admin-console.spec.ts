// Super Admin console: create tenant -> add domain -> status -> mock verify -> active; suspend; audit.
import { test, expect } from "@playwright/test";
import { adminLogin, PLATFORM, ADMIN_KEY } from "../support/helpers";

test.describe.configure({ mode: "serial" });
const slug = `e2e${Date.now().toString(36)}`;
const domain = `book.${slug}.localtest.me`;

test("console requires the admin key", async ({ page }) => {
  await page.goto(`${PLATFORM}/admin`);
  await expect(page.getByTestId("admin-login-form")).toBeVisible();
  await expect(page.getByTestId("admin-console")).toHaveCount(0);
  await page.getByTestId("admin-key").fill("wrong-key");
  await page.getByTestId("admin-login-submit").click();
  await expect(page.getByTestId("admin-login-error")).toBeVisible();
  await expect(page.getByTestId("admin-console")).toHaveCount(0);
});

test("create tenant -> add domain -> pending_dns -> mock verify -> active -> serves the brand", async ({ page, browser }) => {
  await adminLogin(page);
  await page.getByTestId("tenant-name").fill(`E2E ${slug}`);
  await page.getByTestId("tenant-slug").fill(slug);
  await page.getByTestId("tenant-admin-email").fill(`owner@${slug}.test`);
  await page.getByTestId("tenant-create-submit").click();
  await expect(page.getByTestId("tenant-created")).toBeVisible();
  const row = page.locator(`[data-testid=tenant-row][data-slug=${slug}]`);
  await expect(row).toBeVisible();
  await expect(row.getByTestId("tenant-status")).toHaveText("active");

  // new subdomain already serves a branded site (OB-1)
  const visitor = await (await browser.newContext()).newPage();
  const sub = `http://${slug}.platform.localtest.me:${process.env.WEB_PORT ?? 3100}`;
  const res = await visitor.goto(sub);
  expect(res!.status()).toBe(200);
  await expect(visitor.getByTestId("tenant-root")).toBeVisible();

  await row.getByTestId("tenant-open").click();
  await page.getByTestId("domain-input").fill(domain);
  await page.getByTestId("domain-add").click();
  const drow = page.locator(`[data-testid=domain-row][data-domain="${domain}"]`);
  await expect(drow).toBeVisible();
  await expect(drow.getByTestId("domain-status")).toHaveText("pending_dns");
  await expect(drow.getByTestId("dns-record").first()).toBeVisible();

  // custom domain is not live yet
  const pending = await visitor.goto(`http://${domain}:${process.env.WEB_PORT ?? 3100}/`);
  expect([404, 503]).toContain(pending!.status());

  await page.getByTestId("domain-poll").click();
  await expect(drow.getByTestId("domain-status")).toHaveText(/verifying|active/);
  await drow.getByTestId("domain-mock-verify").click().catch(() => undefined); // may be gone if already active
  await page.getByTestId("domain-poll").click();
  await expect.poll(async () => { await page.getByTestId("domain-poll").click(); return drow.getByTestId("domain-status").innerText(); }, { timeout: 30_000, intervals: [1000] }).toBe("active");

  // live over its own host with the tenant's brand (edge cache up to 5 s)
  await expect.poll(async () => (await visitor.goto(`http://${domain}:${process.env.WEB_PORT ?? 3100}/`))!.status(), { timeout: 30_000, intervals: [1500] }).toBe(200);
  await expect(visitor.getByTestId("tenant-root")).toBeVisible();
  await expect(visitor.getByTestId("tenant-root")).toHaveAttribute("data-host", new RegExp(domain.replace(/\./g, "\\.")));
});

test("suspend then activate a tenant", async ({ page, browser }) => {
  await adminLogin(page);
  const row = page.locator(`[data-testid=tenant-row][data-slug=${slug}]`);
  await row.getByTestId("tenant-suspend").click();
  await expect(row.getByTestId("tenant-status")).toHaveText("suspended");
  const v = await (await browser.newContext()).newPage();
  await expect.poll(async () => (await v.goto(`http://${slug}.platform.localtest.me:${process.env.WEB_PORT ?? 3100}/`))!.status(), { timeout: 30_000, intervals: [1500] }).toBeGreaterThanOrEqual(404);
  expect(await v.locator("body").innerText()).not.toContain(`E2E ${slug}`);
  await row.getByTestId("tenant-activate").click();
  await expect(row.getByTestId("tenant-status")).toHaveText("active");
});

test("audit log shows the actions just performed", async ({ page }) => {
  await adminLogin(page);
  await page.getByTestId("tab-audit").click();
  await expect(page.getByTestId("audit-view")).toBeVisible();
  await expect(page.getByTestId("audit-row").first()).toBeVisible();
  await expect(page.getByTestId("audit-view")).toContainText(/tenant/i);
});

test("validation: invalid slug is rejected in the form", async ({ page }) => {
  await adminLogin(page);
  await page.getByTestId("tenant-name").fill("Bad");
  await page.getByTestId("tenant-slug").fill("Bad Slug!");
  await page.getByTestId("tenant-admin-email").fill("a@b.test");
  await page.getByTestId("tenant-create-submit").click();
  await expect(page.getByTestId("tenant-created")).toHaveCount(0);
  void ADMIN_KEY;
});
