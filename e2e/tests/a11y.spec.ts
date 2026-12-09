// NFR Accessibility: WCAG 2.1 AA via axe on key pages of both themes (incl. the dark Globex theme).
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { ACME, GLOBEX, PLATFORM, uiLogin, adminLogin } from "../support/helpers";

const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
async function audit(page: import("@playwright/test").Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(tags).analyze();
  const bad = r.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  expect(bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`), `${label}: serious/critical axe violations`).toEqual([]);
}

for (const [name, origin] of [["acme", ACME], ["globex", GLOBEX]] as const) {
  for (const p of ["/", "/login", "/signup", "/terms", "/flights"]) {
    test(`${name} ${p} has no serious/critical axe violations`, async ({ page }) => {
      await page.goto(`${origin}${p}`);
      await audit(page, `${name}${p}`);
    });
  }
}

test("agency dashboard (acme) is accessible", async ({ page }) => {
  await uiLogin(page, ACME, "agency_admin");
  await page.goto(`${ACME}/agency`);
  await expect(page.getByTestId("agency-dashboard")).toBeVisible();
  await audit(page, "agency/branding");
  for (const t of ["markup", "modules", "team"]) { await page.getByTestId(`tab-${t}`).click(); await audit(page, `agency/${t}`); }
});

test("account page (globex, dark theme) is accessible", async ({ page }) => {
  await uiLogin(page, GLOBEX, "traveler");
  await audit(page, "globex/account");
});

test("admin console is accessible", async ({ page }) => {
  await adminLogin(page);
  await audit(page, "admin/tenants");
  await page.getByTestId("tab-audit").click();
  await audit(page, "admin/audit");
});

test("keyboard: login form is operable with the keyboard only", async ({ page }) => {
  await page.goto(`${ACME}/login`);
  await page.getByTestId("login-email").focus();
  await page.keyboard.type("traveler@acme.test");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Passw0rd!demo");
  await page.keyboard.press("Enter");
  await page.waitForURL(`${ACME}/account`, { timeout: 30_000 });
});

void PLATFORM;
