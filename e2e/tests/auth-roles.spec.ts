// AU-1/AU-2 in the browser: login/signup/logout per role; role-gated pages; host-scoped sessions.
import { test, expect } from "@playwright/test";
import { ACME, GLOBEX, uiLogin, PASSWORD, type Role } from "../support/helpers";

for (const role of ["traveler", "agent", "agency_admin", "super_admin"] as Role[]) {
  test(`login -> account shows role -> logout (${role})`, async ({ page }) => {
    await uiLogin(page, ACME, role);
    await expect(page.getByTestId("account-page")).toBeVisible();
    await expect(page.getByTestId("profile-email")).toHaveText(`${role}@acme.test`);
    await expect(page.getByTestId("profile-role")).toHaveText(role);
    await page.getByTestId("signout").click();
    await page.waitForURL(`${ACME}/`);
    await page.goto(`${ACME}/account`);
    await expect(page).toHaveURL(/\/login/);
  });
}

test("wrong password shows an error and no session", async ({ page }) => {
  await page.goto(`${ACME}/login`);
  await page.getByTestId("login-email").fill("traveler@acme.test");
  await page.getByTestId("login-password").fill("nope-nope-nope");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("login-error")).toBeVisible();
  await page.goto(`${ACME}/account`);
  await expect(page).toHaveURL(/\/login/);
});

test("login form validates empty fields", async ({ page }) => {
  await page.goto(`${ACME}/login`);
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/login/);
});

test("signup creates a traveler and signs them in", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.test`;
  await page.goto(`${ACME}/signup`);
  await page.getByTestId("signup-name").fill("E2E Traveler");
  await page.getByTestId("signup-email").fill(email);
  await page.getByTestId("signup-password").fill("Sup3rSecret!pw");
  await page.getByTestId("signup-submit").click();
  await page.waitForURL(`${ACME}/account`, { timeout: 30_000 });
  await expect(page.getByTestId("profile-role")).toHaveText("traveler");
  await expect(page.getByTestId("profile-email")).toHaveText(email);
});

test("signup with a weak password is rejected in the UI", async ({ page }) => {
  await page.goto(`${ACME}/signup`);
  await page.getByTestId("signup-email").fill("weak@example.test");
  await page.getByTestId("signup-password").fill("123");
  await page.getByTestId("signup-submit").click();
  await expect(page).toHaveURL(/\/signup/);
});

test.describe("role-gated pages", () => {
  test("anonymous -> /agency and /account redirect to /login", async ({ page }) => {
    for (const p of ["/agency", "/account"]) { await page.goto(`${ACME}${p}`); await expect(page).toHaveURL(/\/login/); }
  });
  test("traveler is NOT allowed on /agency", async ({ page }) => {
    await uiLogin(page, ACME, "traveler");
    await page.goto(`${ACME}/agency`);
    await expect(page.getByTestId("forbidden")).toBeVisible();
    await expect(page.getByTestId("agency-dashboard")).toHaveCount(0);
    await expect(page.getByTestId("nav-agency")).toHaveCount(0);
  });
  test("agent sees bookings view only (no branding/markup/modules/team tabs)", async ({ page }) => {
    await uiLogin(page, ACME, "agent");
    await page.goto(`${ACME}/agency`);
    await expect(page.getByTestId("agency-dashboard")).toBeVisible();
    await expect(page.getByTestId("tab-bookings")).toBeVisible();
    for (const t of ["branding", "markup", "modules", "team"]) await expect(page.getByTestId(`tab-${t}`)).toHaveCount(0);
  });
  test("agency admin sees the full dashboard", async ({ page }) => {
    await uiLogin(page, ACME, "agency_admin");
    await page.goto(`${ACME}/agency`);
    for (const t of ["branding", "markup", "modules", "team", "bookings"]) await expect(page.getByTestId(`tab-${t}`)).toBeVisible();
  });
  test("agency admin cannot reach the platform admin API from the browser session", async ({ page }) => {
    await uiLogin(page, ACME, "agency_admin");
    const r = await page.request.get(`${ACME}/api/admin/audit-logs`);
    expect(r.status()).toBe(403);
  });
  test("super admin session can read the admin API", async ({ page }) => {
    await uiLogin(page, ACME, "super_admin");
    expect((await page.request.get(`${ACME}/api/admin/audit-logs`)).status()).toBe(200);
  });
});

test.describe("sessions are host-scoped", () => {
  test("a session on acme is not a session on globex (separate cookie jars per host)", async ({ page, context }) => {
    await uiLogin(page, ACME, "agency_admin");
    const cookies = await context.cookies(ACME);
    const sess = cookies.find((c) => c.name === "wl_session");
    expect(sess, "wl_session cookie").toBeTruthy();
    // host-only cookie: Playwright reports the exact host, never a parent domain with a leading dot
    expect(sess!.domain.startsWith(".")).toBe(false);
    expect(sess!.httpOnly).toBe(true);
    await page.goto(`${GLOBEX}/account`);
    await expect(page).toHaveURL(/\/login/);
  });
  test("injecting acme's cookie value onto the globex host does not authenticate", async ({ page, context }) => {
    await uiLogin(page, ACME, "agency_admin");
    const sess = (await context.cookies(ACME)).find((c) => c.name === "wl_session")!;
    await context.addCookies([{ name: "wl_session", value: sess.value, url: GLOBEX, httpOnly: true }]);
    await page.goto(`${GLOBEX}/agency`);
    await expect(page.getByTestId("agency-dashboard")).toHaveCount(0);
    await page.goto(`${GLOBEX}/account`);
    await expect(page).toHaveURL(/\/login/);
    const r = await page.request.get(`${GLOBEX}/api/tenant/config`);
    expect([401, 403]).toContain(r.status());
  });
  test("same email signs in separately per tenant (globex traveler cannot sign in to acme)", async ({ page }) => {
    await page.goto(`${ACME}/login`);
    await page.getByTestId("login-email").fill("traveler@globex.test");
    await page.getByTestId("login-password").fill(PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page.getByTestId("login-error")).toBeVisible();
  });
});

test("magic link: request in the UI, read the link from the dev outbox, land signed in", async ({ page, request }) => {
  await page.goto(`${ACME}/login`);
  await page.getByTestId("tab-magic").click();
  await page.getByTestId("login-email").fill("agent@acme.test");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("magic-sent")).toBeVisible();
  let link = "";
  await expect.poll(async () => {
    const r = await request.get(`${ACME}/api/dev/outbox`, { headers: { authorization: `Bearer ${process.env.ADMIN_API_KEY ?? "dev-admin-key"}` } });
    const mails = ((await r.json()).mails ?? []) as { kind: string; to: string; text: string }[];
    const m = mails.find((x) => x.kind === "magic_link" && x.to === "agent@acme.test");
    link = m ? (/https?:\/\/\S+/.exec(m.text)?.[0] ?? "") : "";
    return link;
  }, { timeout: 15_000 }).not.toBe("");
  await page.goto(link);
  await page.waitForURL(`${ACME}/account`, { timeout: 30_000 });
  await expect(page.getByTestId("profile-email")).toHaveText("agent@acme.test");
  await expect(page.getByTestId("profile-role")).toHaveText("agent");
  // single use
  await page.context().clearCookies();
  await page.goto(link);
  await expect(page).not.toHaveURL(`${ACME}/account`);
});
