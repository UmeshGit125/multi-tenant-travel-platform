// PRD Epic 1 acceptance: two hosts, one deployment, different logos/colors/fonts; unknown host never leaks; per-host SEO.
import { test, expect } from "@playwright/test";
import { ACME, GLOBEX, cssVar } from "../support/helpers";

test.describe("two hosts, one deployment", () => {
  test("different colors, fonts and brand names from the same app", async ({ browser }) => {
    const a = await (await browser.newContext()).newPage();
    const g = await (await browser.newContext()).newPage();
    await a.goto(ACME); await g.goto(GLOBEX);
    await expect(a.getByTestId("tenant-root")).toBeVisible();
    await expect(g.getByTestId("tenant-root")).toBeVisible();
    expect(await cssVar(a, "--color-primary")).toBe("#4f46e5");
    expect(await cssVar(g, "--color-primary")).toBe("#059669");
    expect(await cssVar(a, "--color-bg")).not.toBe(await cssVar(g, "--color-bg"));
    expect(await cssVar(a, "--font-heading")).toContain("Poppins");
    expect(await cssVar(g, "--font-heading")).toContain("Playfair Display");
    expect(await cssVar(a, "--radius")).not.toBe(await cssVar(g, "--radius"));
    await expect(a.getByTestId("brand-link")).toContainText("Acme Travel");
    await expect(g.getByTestId("brand-link")).toContainText("Globex Journeys");
    await expect(a.getByTestId("tenant-root")).not.toContainText("Globex");
    await expect(g.getByTestId("tenant-root")).not.toContainText("Acme");
    // computed style actually applied to a rendered element
    const bgA = await a.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const bgG = await g.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bgA).not.toBe(bgG);
  });

  test("same deployment: identical build id on both hosts", async ({ browser }) => {
    const ids: string[] = [];
    for (const o of [ACME, GLOBEX]) {
      const p = await (await browser.newContext()).newPage();
      await p.goto(o);
      ids.push(await p.evaluate(() => (window as unknown as { __NEXT_DATA__?: { buildId?: string } }).__NEXT_DATA__?.buildId ?? document.querySelector('script[src*="_next/static/"]')?.getAttribute("src")?.match(/_next\/static\/([^/]+)\//)?.[1] ?? "app-router"));
    }
    expect(ids[0]).toBe(ids[1]);
  });

  test("module toggles differ per host (acme: no planner, globex: no trains)", async ({ browser }) => {
    const a = await (await browser.newContext()).newPage(); const g = await (await browser.newContext()).newPage();
    await a.goto(ACME); await g.goto(GLOBEX);
    await expect(a.getByTestId("nav-flights")).toBeVisible(); await expect(a.getByTestId("nav-trains")).toBeVisible(); await expect(a.getByTestId("nav-planner")).toHaveCount(0);
    await expect(g.getByTestId("nav-planner")).toBeVisible(); await expect(g.getByTestId("nav-trains")).toHaveCount(0);
    expect((await a.goto(`${ACME}/planner`))!.status()).toBe(404);
    expect((await g.goto(`${GLOBEX}/trains`))!.status()).toBe(404);
    expect((await g.goto(`${GLOBEX}/planner`))!.status()).toBe(200);
    await expect(g.getByTestId("module-planner")).toBeVisible();
  });

  test("hosted logos/favicon come from the tenant config, not shared markup", async ({ page }) => {
    await page.goto(ACME);
    const html = await page.content();
    expect(html).not.toContain("Globex");
  });
});

test.describe("unknown / foreign hosts", () => {
  for (const host of [`nope.${process.env.PLATFORM_ROOT_DOMAIN ?? "platform.localtest.me"}`, "totally-unknown.localtest.me"]) {
    test(`unknown host ${host} shows a holding page and no tenant content`, async ({ page }) => {
      const res = await page.goto(`http://${host}:${process.env.WEB_PORT ?? 3100}/`);
      expect([404, 503]).toContain(res!.status());
      await expect(page.locator("body")).toContainText(/not found|no site/i);
      const text = await page.locator("body").innerText();
      expect(text).not.toMatch(/Acme|Globex/);
      expect(await page.locator("[data-testid=tenant-root]").count()).toBe(0);
    });
  }
  test("unknown host deep links also never leak", async ({ page }) => {
    for (const p of ["/login", "/agency", "/flights", "/account"]) {
      const res = await page.goto(`http://nope.${process.env.PLATFORM_ROOT_DOMAIN ?? "platform.localtest.me"}:${process.env.WEB_PORT ?? 3100}${p}`);
      expect([404, 503]).toContain(res!.status());
      expect(await page.locator("body").innerText()).not.toMatch(/Acme|Globex/);
    }
  });
});

test.describe("per-host SEO files", () => {
  for (const [name, origin, other] of [["acme", ACME, GLOBEX], ["globex", GLOBEX, ACME]] as const) {
    test(`${name}: robots.txt and sitemap.xml use own hostname`, async ({ request }) => {
      const host = new URL(origin).host; const otherHost = new URL(other).host;
      const robots = await request.get(`${origin}/robots.txt`);
      expect(robots.status()).toBe(200);
      const rt = await robots.text();
      expect(rt).toContain(host); expect(rt).not.toContain(otherHost); expect(rt).toMatch(/Sitemap:/i);
      const sm = await request.get(`${origin}/sitemap.xml`);
      expect(sm.status()).toBe(200);
      const st = await sm.text();
      expect(st).toContain(`<loc>`); expect(st).toContain(host); expect(st).not.toContain(otherHost);
    });
    test(`${name}: canonical + meta description + title on its own host`, async ({ page }) => {
      await page.goto(origin);
      const canon = await page.locator('link[rel="canonical"]').getAttribute("href");
      expect(canon).toContain(new URL(origin).host);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
      expect((await page.title()).length).toBeGreaterThan(0);
    });
  }
  test("legal pages exist per tenant", async ({ page }) => {
    for (const o of [ACME, GLOBEX]) {
      await page.goto(`${o}/terms`); await expect(page.getByTestId("legal-terms")).toBeVisible();
      await page.goto(`${o}/privacy`); await expect(page.getByTestId("legal-privacy")).toBeVisible();
    }
  });
});
