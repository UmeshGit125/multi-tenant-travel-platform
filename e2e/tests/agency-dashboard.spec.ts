// TH-3/4/5, OB-2/3: agency dashboard changes reflect live with no deploy; module toggle; asset upload; contrast.
import { test, expect } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
import zlib from "node:zlib";
import { ACME, uiLogin, cssVar } from "../support/helpers";

function png(w: number, h: number): Buffer {
  const T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const ch = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w * 3; x++) raw[y * (w * 3 + 1) + 1 + x] = (x * 5 + y) & 255;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch("IHDR", ih), ch("IDAT", zlib.deflateSync(raw)), ch("IEND", Buffer.alloc(0))]);
}

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => { await uiLogin(page, ACME, "agency_admin"); await page.goto(`${ACME}/agency`); await expect(page.getByTestId("agency-dashboard")).toBeVisible(); });

test("primary color change is visible on the public site without a deploy", async ({ page, browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(ACME);
  expect(await cssVar(visitor, "--color-primary")).toBe("#4f46e5");
  await page.getByTestId("color-primary").fill("#aa3344");
  await page.getByTestId("config-save").click();
  await expect(page.getByTestId("config-saved")).toBeVisible();
  await expect.poll(async () => { await visitor.reload(); return cssVar(visitor, "--color-primary"); }, { timeout: 60_000, intervals: [1000] }).toBe("#aa3344");
  // restore
  await page.getByTestId("color-primary").fill("#4f46e5");
  await page.getByTestId("config-save").click();
  await expect(page.getByTestId("config-saved")).toBeVisible();
  await expect.poll(async () => { await visitor.reload(); return cssVar(visitor, "--color-primary"); }, { timeout: 60_000 }).toBe("#4f46e5");
});

test("low text/background contrast warns and the server rejects the save (422)", async ({ page }) => {
  await page.getByTestId("color-text").fill("#cccccc");
  await expect(page.getByTestId("contrast-warning")).toBeVisible();
  await page.getByTestId("config-save").click();
  await expect(page.getByTestId("config-error")).toBeVisible();
  await expect(page.getByTestId("config-error")).toContainText(/contrast/i);
  await page.reload();
  await expect(page.getByTestId("color-text")).toHaveValue("#111827");
});

test("module toggle: trains off -> nav hidden + /trains is 404; on again restores", async ({ page, browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  await page.getByTestId("tab-modules").click();
  await page.getByTestId("module-toggle-trains").uncheck();
  await page.getByTestId("config-save").click();
  await expect(page.getByTestId("config-saved")).toBeVisible();
  await visitor.goto(ACME);
  await expect(visitor.getByTestId("nav-trains")).toHaveCount(0);
  await expect(visitor.getByTestId("module-card-trains")).toHaveCount(0);
  expect((await visitor.goto(`${ACME}/trains`))!.status()).toBe(404);
  await expect(visitor.getByTestId("not-found")).toBeVisible();
  const sm = await visitor.request.get(`${ACME}/sitemap.xml`);
  expect(await sm.text()).not.toContain("/trains");
  await page.getByTestId("module-toggle-trains").check();
  await page.getByTestId("config-save").click();
  await expect(page.getByTestId("config-saved")).toBeVisible();
  expect((await visitor.goto(`${ACME}/trains`))!.status()).toBe(200);
  await expect(visitor.getByTestId("module-trains")).toBeVisible();
});

test("logo upload: stored under tenants/<id>/, served from the CDN, shown in the header", async ({ page, browser }, info) => {
  const file = path.join(info.outputDir, "logo.png");
  fs.mkdirSync(info.outputDir, { recursive: true });
  fs.writeFileSync(file, png(900, 300));
  await page.getByTestId("upload-logo").setInputFiles(file);
  await expect(page.getByTestId("upload-error")).toHaveCount(0);
  await expect(page.getByText(/Current: .*\/tenants\/[0-9a-f-]{36}\//)).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("config-save").click();
  await expect(page.getByTestId("config-saved")).toBeVisible();
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(ACME);
  const logo = visitor.getByTestId("brand-logo");
  await expect(logo).toBeVisible();
  const src = (await logo.getAttribute("src"))!;
  expect(src).toMatch(/\/tenants\/[0-9a-f-]{36}\/logo\//);
  const r = await visitor.request.get(src);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toMatch(/image\//);
});

test("upload of a non-image is rejected with a visible error", async ({ page }, info) => {
  const bad = path.join(info.outputDir, "evil.png");
  fs.mkdirSync(info.outputDir, { recursive: true });
  fs.writeFileSync(bad, "<html><script>alert(1)</script></html>");
  await page.getByTestId("upload-logo").setInputFiles(bad);
  await expect(page.getByTestId("upload-error")).toBeVisible();
});

test("markup rules can be added and saved", async ({ page }) => {
  await page.getByTestId("tab-markup").click();
  const before = await page.locator('[data-testid^="markup-row-"]').count();
  await page.getByTestId("markup-add").click();
  await page.getByTestId(`markup-value-${before}`).fill("7.5");
  await page.getByTestId("config-save").click();
  await expect(page.getByTestId("config-saved")).toBeVisible();
  await page.reload(); await page.getByTestId("tab-markup").click();
  await expect(page.getByTestId(`markup-value-${before}`)).toHaveValue("7.5");
});

test("team: invite an agent", async ({ page }) => {
  await page.getByTestId("tab-team").click();
  await page.getByTestId("invite-email").fill(`agent-${Date.now()}@example.test`);
  await page.getByTestId("invite-submit").click();
  await expect(page.getByTestId("invite-success")).toBeVisible();
});

test.afterAll(async ({ browser }) => {
  // restore the seeded state for other specs
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await uiLogin(page, ACME, "agency_admin");
  await page.request.patch(`${ACME}/api/tenant/config`, { data: { brand: { colors: { primary: "#4f46e5", text: "#111827" }, logoUrl: null }, modules: { flights: true, trains: true, planner: false } } });
  await ctx.close();
});
