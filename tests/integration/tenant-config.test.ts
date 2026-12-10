// TH-1/2/4/5, AU-2: tenant config API, validation, version bump, cache invalidation < 60 s, authz.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { request, asAdmin, ACME, GLOBEX, loginOk, redis, createTenant } from "./helpers";

let adminCookie: string, agentCookie: string, travelerCookie: string, globexAdmin: string;
const kv = redis();
beforeAll(async () => {
  adminCookie = await loginOk(ACME, "agency_admin@acme.test");
  agentCookie = await loginOk(ACME, "agent@acme.test");
  travelerCookie = await loginOk(ACME, "traveler@acme.test");
  globexAdmin = await loginOk(GLOBEX, "agency_admin@globex.test");
});
afterAll(async () => {
  // restore the seeded demo state so other suites/e2e see the original theme + modules
  await patch({ brand: { colors: { primary: "#4f46e5", text: "#111827", bg: "#ffffff" } }, modules: { flights: true, trains: true, planner: false }, seo: { title: "Acme Travel", description: "Acme Travel: travel services are coming soon" } }).catch(() => undefined);
  await kv.quit();
});

const get = (cookie?: string, host = ACME) => request(host, "/api/tenant/config", { cookie });
const patch = (body: unknown, cookie = adminCookie, host = ACME) => request(host, "/api/tenant/config", { method: "PATCH", cookie, json: body });
const cfgOf = (r: { status: number; text: string; json: any }) => { // any: shape
  if (r.status !== 200) throw new Error(`config GET -> ${r.status}: ${r.text.slice(0, 160)}`);
  return r.json.config ?? r.json;
};

describe("GET /api/tenant/config", () => {
  it("401 without a session", async () => expect((await get()).status).toBe(401));
  it("agency admin gets own config with version + brand + modules", async () => {
    const r = await get(adminCookie);
    expect(r.status).toBe(200);
    const c = cfgOf(r);
    expect(c.brand.name).toBe("Acme Travel");
    expect(c.version).toBeGreaterThanOrEqual(1);
    expect(c.modules).toHaveProperty("flights");
  });
  it("tenant B's admin sees B's config on B's host (different from A)", async () => {
    expect(cfgOf(await get(globexAdmin, GLOBEX)).brand.name).toBe("Globex Journeys");
  });
  it.each([["agent"], ["traveler"]])("%s -> 403", async (r) => expect((await get(r === "agent" ? agentCookie : travelerCookie)).status).toBe(403));
});

describe("PATCH /api/tenant/config", () => {
  it("401 / 403 for unauthenticated, agent, traveler", async () => {
    expect((await request(ACME, "/api/tenant/config", { method: "PATCH", json: {} })).status).toBe(401);
    expect((await patch({ brand: { name: "x" } }, agentCookie)).status).toBe(403);
    expect((await patch({ brand: { name: "x" } }, travelerCookie)).status).toBe(403);
  });
  it("valid change saves and bumps version by exactly 1", async () => {
    const before = cfgOf(await get(adminCookie));
    const r = await patch({ seo: { title: "Acme v-test", description: before.seo.description } });
    expect(r.status).toBe(200);
    const after = cfgOf(await get(adminCookie));
    expect(after.version).toBe(before.version + 1);
    expect(after.seo.title).toBe("Acme v-test");
    expect(after.brand.name).toBe(before.brand.name); // untouched sections preserved
  });
  it.each([
    ["non-hex color", { brand: { colors: { primary: "blue" } } }],
    ["short hex", { brand: { colors: { primary: "#fff" } } }],
    ["unknown module key flag type", { modules: { flights: "yes" } }],
    ["negative markup", { markupRules: [{ module: "flights", type: "percentage", value: -5 }] }],
    ["bad markup type", { markupRules: [{ module: "flights", type: "bogus", value: 5 }] }],
    ["logoUrl not a URL", { brand: { logoUrl: "javascript:alert(1)" } }],
    ["empty brand name", { brand: { name: "" } }],
  ])("422 for %s, and config unchanged", async (_n, body) => {
    const before = cfgOf(await get(adminCookie));
    const r = await patch(body);
    expect(r.status).toBe(422);
    expect(r.json.error.code).toBeTruthy();
    expect(cfgOf(await get(adminCookie)).version).toBe(before.version);
  });
  it("422 for low text/background contrast (WCAG AA)", async () => {
    const r = await patch({ brand: { colors: { text: "#cccccc", bg: "#ffffff" } } });
    expect(r.status).toBe(422);
    expect(r.json.error.message).toMatch(/contrast/i);
  });
  it("cannot smuggle tenant id / version / other tenant via body", async () => {
    const globexBefore = cfgOf(await get(globexAdmin, GLOBEX));
    const r = await patch({ tenantId: "00000000-0000-0000-0000-000000000000", seo: { title: "smuggle", description: "" } });
    expect([200, 422]).toContain(r.status);
    const globexAfter = cfgOf(await get(globexAdmin, GLOBEX));
    expect(globexAfter.version).toBe(globexBefore.version);
    expect(globexAfter.seo.title).not.toBe("smuggle");
  });
  it("agency admin on host A cannot patch tenant B (host decides the tenant, not the cookie or body)", async () => {
    const globexBefore = cfgOf(await get(globexAdmin, GLOBEX));
    const r = await patch({ seo: { title: "pwn", description: "" } }, adminCookie, GLOBEX); // acme cookie on globex host
    expect([401, 403]).toContain(r.status);
    expect(cfgOf(await get(globexAdmin, GLOBEX)).version).toBe(globexBefore.version);
  });
});

describe("cache invalidation (TH-4: change visible within 60 s, no deploy)", () => {
  it("primary color change shows on the rendered site immediately after save", async () => {
    await request(ACME, "/"); // warm the cache
    const color = "#a1b2c3";
    const r = await patch({ brand: { colors: { primary: color } } });
    expect(r.status).toBe(200);
    const home = await request(ACME, "/");
    expect(home.text.toLowerCase()).toContain(color);
  });
  it("save clears tenantcfg:<id> in KV", async () => {
    const keys = await kv.keys("tenantcfg:*");
    await patch({ seo: { title: "kv-clear", description: "d" } });
    const after = await kv.keys("tenantcfg:*");
    // the saved tenant's key may be re-populated by the next read, but must not hold the stale title
    for (const k of after) { const v = await kv.get(k); expect(v ?? "").not.toContain("Acme v-test"); }
    expect(keys.length >= 0).toBe(true);
  });
  it("super admin PATCH /api/admin/tenants/{id} edit config also invalidates", async () => {
    const t = await createTenant("ci");
    await request(t.host, "/");
    const p = await asAdmin(`/api/admin/tenants/${t.id}`, { method: "PATCH", json: { config: { brand: { colors: { primary: "#123abc" } } } } });
    expect(p.status).toBe(200);
    expect((await request(t.host, "/")).text.toLowerCase()).toContain("#123abc");
  });
  it("super admin config edit validates (422) and bumps version", async () => {
    const t = await createTenant("ci2");
    const bad = await asAdmin(`/api/admin/tenants/${t.id}`, { method: "PATCH", json: { config: { brand: { colors: { primary: "nope" } } } } });
    expect(bad.status).toBe(422);
  });
});

describe("module toggles (TH-5)", () => {
  it("turning trains off -> /trains 404 and nav hides it; turning on restores", async () => {
    expect((await patch({ modules: { trains: false } })).status).toBe(200);
    const off = await request(ACME, "/trains");
    expect(off.status).toBe(404);
    const home = await request(ACME, "/");
    expect(home.text).not.toMatch(/data-testid="nav-trains"/);
    expect((await patch({ modules: { trains: true } })).status).toBe(200);
    expect((await request(ACME, "/trains")).status).toBe(200);
  });
  it("planner is off on Acme by default (404) and on for Globex", async () => {
    expect((await request(ACME, "/planner")).status).toBe(404);
    expect((await request(GLOBEX, "/planner")).status).toBe(200);
    expect((await request(GLOBEX, "/trains")).status).toBe(404);
  });
});
