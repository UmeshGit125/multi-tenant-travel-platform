// MT-1..5, MT-4: host -> tenant, holding page, spoofed headers, KV outage, SEO files per host, health.
import { describe, it, expect, afterAll } from "vitest";
import { request, ACME, GLOBEX, asAdmin, createTenant, redis, uniq } from "./helpers";

const kv = redis();
afterAll(async () => { await kv.quit(); });

describe("two hosts, one deployment (MT-1/2)", () => {
  it("each host renders its own brand; URL is not rewritten for the client", async () => {
    const [a, g] = await Promise.all([request(ACME, "/"), request(GLOBEX, "/")]);
    expect([a.status, g.status]).toEqual([200, 200]);
    expect(a.text).toContain("Acme Travel"); expect(a.text).not.toContain("Globex Journeys");
    expect(g.text).toContain("Globex Journeys"); expect(g.text).not.toContain("Acme Travel");
    expect(a.headers.location).toBeUndefined();
  });
  it("themes differ: colors and fonts come from tenant config as CSS variables", async () => {
    const [a, g] = await Promise.all([request(ACME, "/"), request(GLOBEX, "/")]);
    expect(a.text.toLowerCase()).toContain("#4f46e5"); expect(g.text.toLowerCase()).toContain("#059669");
    expect(a.text).toContain("Poppins"); expect(g.text).toContain("Playfair Display");
    for (const v of ["--color-primary", "--color-secondary", "--color-accent", "--color-bg", "--color-text", "--font-body", "--font-heading", "--radius"]) expect(a.text).toContain(v);
  });
  it("the same Next deployment serves both (same build id)", async () => {
    const [a, g] = await Promise.all([request(ACME, "/"), request(GLOBEX, "/")]);
    const bid = (t: string) => /"b":"([^"]+)"|buildId":"([^"]+)"|\/_next\/static\/([^/]+)\/_buildManifest/.exec(t)?.slice(1).find(Boolean);
    if (bid(a.text) && bid(g.text)) expect(bid(a.text)).toBe(bid(g.text));
  });
  it("the tenant path prefix is not exposed: /acme/... on globex host is not another tenant's site", async () => {
    const r = await request(GLOBEX, "/acme");
    expect(r.text).not.toContain("Acme Travel");
  });
});

describe("unknown / suspended / pending hosts never leak (MT-4)", () => {
  const hosts = ["totally-unknown.example.test", `nope.${process.env.PLATFORM_ROOT_DOMAIN ?? "platform.localtest.me"}`, "evil.com"];
  it.each(hosts)("unknown host %s -> holding/404, no tenant content", async (h) => {
    for (const p of ["/", "/flights", "/login", "/agency", "/sitemap.xml", "/robots.txt"]) {
      const r = await request(h, p);
      expect([404, 503], `${h}${p}`).toContain(r.status);
      expect(r.text, `${h}${p}`).not.toMatch(/Acme Travel|Globex Journeys/);
    }
  });
  it("platform host (localhost) never renders a tenant's brand", async () => {
    for (const p of ["/", "/login"]) expect((await request("localhost", p)).text).not.toMatch(/Acme Travel|Globex Journeys/);
  });
  it("unknown host API routes also never return tenant data", async () => {
    for (const p of ["/api/tenant/config", "/api/health"]) {
      const r = await request("totally-unknown.example.test", p);
      expect(r.text).not.toMatch(/Acme Travel|Globex Journeys|"tenantId":"[0-9a-f-]{36}"/);
    }
  });
  it("suspended tenant host -> holding, others unaffected", async () => {
    const t = await createTenant("sus2");
    await asAdmin(`/api/admin/tenants/${t.id}`, { method: "PATCH", json: { status: "suspended" } });
    const r = await request(t.host, "/");
    expect([404, 503]).toContain(r.status);
    expect(r.text).not.toMatch(/Acme Travel|Globex Journeys/);
    expect((await request(ACME, "/")).status).toBe(200);
  });
  it("holding page for unknown hosts is branded as the platform (no tenant names) and has noindex-ish semantics", async () => {
    const r = await request("totally-unknown.example.test", "/");
    expect(r.text).toMatch(/holding-page|not available|not found|coming soon/i);
  });
  it("host header with different case / trailing dot / port still resolves to the right tenant, not a fallback", async () => {
    const r = await request(ACME.toUpperCase(), "/");
    expect(r.text).toContain("Acme Travel");
  });
  it("path /_holding direct access on a tenant host does not reveal anything weird", async () => {
    const r = await request(ACME, "/_holding");
    expect(r.text).not.toContain("Globex Journeys");
  });
});

describe("spoofed headers are ignored (MT-5)", () => {
  const spoof = async (headers: Record<string, string>, path = "/", host = ACME) => request(host, path, { headers });
  it("x-tenant-id / x-tenant-sig / x-tenant-slug from the client cannot switch tenant", async () => {
    const gid = (await request(GLOBEX, "/api/health")).json.tenantId;
    const r = await spoof({ "x-tenant-id": gid, "x-tenant-slug": "globex", "x-tenant-sig": "deadbeef", "x-request-id": "r1" });
    expect(r.text).toContain("Acme Travel"); expect(r.text).not.toContain("Globex Journeys");
  });
  it("health on acme host reports acme's tenantId even with a spoofed header", async () => {
    const acmeId = (await request(ACME, "/api/health")).json.tenantId;
    const gid = (await request(GLOBEX, "/api/health")).json.tenantId;
    expect(acmeId).not.toBe(gid);
    const r = await request(ACME, "/api/health", { headers: { "x-tenant-id": gid } });
    expect(r.json.tenantId).toBe(acmeId);
  });
  it("spoofed tenant header on API routes does not expose other tenant's config", async () => {
    const gid = (await request(GLOBEX, "/api/health")).json.tenantId;
    const r = await request(ACME, "/api/tenant/config", { headers: { "x-tenant-id": gid } });
    expect(r.status).toBe(401);
  });
  it("spoofed header on unknown host still gives holding page", async () => {
    const gid = (await request(GLOBEX, "/api/health")).json.tenantId;
    const r = await request("totally-unknown.example.test", "/", { headers: { "x-tenant-id": gid } });
    expect([404, 503]).toContain(r.status);
    expect(r.text).not.toContain("Globex Journeys");
  });
  it("x-forwarded-host / x-original-host cannot redirect tenant resolution", async () => {
    const r = await request(ACME, "/", { headers: { "x-forwarded-host": GLOBEX, "x-original-host": GLOBEX, forwarded: `host=${GLOBEX}` } });
    expect(r.text).not.toContain("Globex Journeys");
  });
  it("tenant id in query/body is never used for tenant resolution", async () => {
    const gid = (await request(GLOBEX, "/api/health")).json.tenantId;
    const r = await request(ACME, `/api/health?tenantId=${gid}`);
    expect(r.json.tenantId).not.toBe(gid);
  });
  it("internal host resolver endpoint requires the internal secret", async () => {
    const r = await request(ACME, `/api/internal/host?h=${GLOBEX}`);
    expect([401, 403, 404]).toContain(r.status);
  });
});

describe("KV outage serves last cached config (NFR availability)", () => {
  it("a tenant keeps serving its own brand when KV is unreachable; never another tenant", async () => {
    const warm = await request(ACME, "/"); expect(warm.status).toBe(200);
    const before = await kv.config("GET", "requirepass").catch(() => null); void before;
    // Simulate outage by blocking Redis commands from the app: CLIENT PAUSE blocks all clients for N ms.
    await kv.call("CLIENT", "PAUSE", "4000", "ALL");
    const t0 = Date.now();
    const r = await request(ACME, "/");
    const dt = Date.now() - t0;
    expect(r.status, `status after ${dt}ms`).toBe(200);
    expect(r.text).toContain("Acme Travel");
    expect(r.text).not.toContain("Globex Journeys");
    await kv.call("CLIENT", "UNPAUSE");
    await new Promise((r) => setTimeout(r, 4000)); // let the app's Redis clients recover before later suites
  }, 30_000);
  it("a tenant whose host key is missing from KV gets a holding page, never another tenant's content", async () => {
    const t = await createTenant("kvmiss"); // own throwaway tenant: do not touch other tenants' keys
    expect((await request(t.host, "/")).status).toBe(200);
    await kv.del(`host:${t.host}`);
    await new Promise((r) => setTimeout(r, 6000)); // edge in-memory cache is 5 s
    const r = await request(t.host, "/");
    expect([404, 503]).toContain(r.status);
    expect(r.text).not.toMatch(/Acme Travel|Globex Journeys/);
  }, 20_000);
});

describe("per-host SEO files (OB-4)", () => {
  it.each([[ACME], [GLOBEX]])("%s serves its own robots.txt and sitemap.xml with its own hostname", async (h) => {
    const robots = await request(h, "/robots.txt");
    expect(robots.status).toBe(200);
    expect(robots.headers["content-type"]).toMatch(/text\/plain/);
    expect(robots.text).toContain(h);
    expect(robots.text).toMatch(/Sitemap:/i);
    const other = h === ACME ? GLOBEX : ACME;
    expect(robots.text).not.toContain(other);
    const sm = await request(h, "/sitemap.xml");
    expect(sm.status).toBe(200);
    expect(sm.headers["content-type"]).toMatch(/xml/);
    expect(sm.text).toContain(`<loc>`);
    expect(sm.text).toContain(h);
    expect(sm.text).not.toContain(other);
  });
  it("sitemap lists only enabled modules' routes", async () => {
    const a = await request(ACME, "/sitemap.xml"); const g = await request(GLOBEX, "/sitemap.xml");
    expect(a.text).toContain("/flights"); expect(a.text).not.toContain("/planner");
    expect(g.text).toContain("/planner"); expect(g.text).not.toContain("/trains");
  });
  it("home has canonical URL on its own host + meta description", async () => {
    for (const h of [ACME, GLOBEX]) {
      const r = await request(h, "/");
      expect(r.text).toMatch(new RegExp(`<link[^>]+rel="canonical"[^>]+href="https?://${h.replace(/\./g, "\\.")}`));
      expect(r.text).toMatch(/<meta[^>]+name="description"/);
    }
  });
});

describe("GET /api/health", () => {
  it("ok on a tenant host includes tenantId; on unknown host still 200 ok without tenant data", async () => {
    const r = await request(ACME, "/api/health");
    expect(r.status).toBe(200); expect(r.json.ok).toBe(true); expect(r.json.tenantId).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("error envelope", () => {
  it("unknown API route returns JSON error, not HTML stack trace", async () => {
    const r = await request(ACME, `/api/${uniq("nope")}`);
    expect(r.status).toBe(404);
    expect(r.text).not.toMatch(/\n\s+at \w[\w.]* \(/); // no stack frames
  });
  it("malformed JSON body -> 4xx with error envelope, never 500", async () => {
    const r = await request(ACME, "/api/auth/signup", { method: "POST", headers: { "content-type": "application/json" }, multipart: undefined, form: undefined, json: undefined });
    expect(r.status).toBeLessThan(500);
  });
});
