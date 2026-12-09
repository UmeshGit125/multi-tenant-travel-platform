// MT-7 domain status state machine, unit level (DB/KV/Vercel mocked): pending_dns -> verifying -> active|failed,
// KV host record written ONLY on active.
import { describe, it, expect, vi, beforeEach } from "vitest";

type Row = { id: string; tenantId: string; domain: string; status: string; isSubdomain: boolean; pollCount: number; lastError: string | null; verifiedAt: Date | null; tenant: { slug: string; status: string } };
const rows: Row[] = [];
const kvSet = vi.fn(async () => undefined);
const checks = new Map<string, { status: string; error?: string } | Error>();

vi.mock("@wl/db", () => {
  const tx = {
    tenantDomain: {
      findMany: async () => rows.filter((r) => !r.isSubdomain && ["pending_dns", "verifying"].includes(r.status)).map((r) => ({ ...r })), // copies, like a real DB read
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const r = rows.find((x) => x.id === where.id)!;
        r.status = data.status as string; r.lastError = (data.lastError as string | null) ?? null; r.pollCount += 1;
        if (data.verifiedAt) r.verifiedAt = data.verifiedAt as Date;
        return r;
      },
    },
  };
  return { adminRead: async (fn: (t: unknown) => unknown) => fn(tx), withAdmin: async (_a: unknown, _act: string, fn: (t: unknown) => unknown) => fn(tx) };
});
vi.mock("../../apps/web/src/server/kv", () => ({ setHostRecord: kvSet, deleteHostRecord: vi.fn(), redis: () => ({}) }));
vi.mock("../../apps/web/src/server/email", () => ({ brandFor: vi.fn(), domainStatusEmail: vi.fn(), sendMail: vi.fn(async () => undefined) }));
vi.mock("../../apps/web/src/server/vercel", () => ({
  vercelClient: () => ({ checkDomain: async (d: string) => { const c = checks.get(d); if (c instanceof Error) throw c; return c ?? { status: "verifying" }; } }),
  mockVercel: () => null,
}));

const { pollDomainsOnce, normalizeDomain } = await import("../../apps/web/src/server/domains");
const mk = (domain: string, status = "pending_dns", tenantStatus = "active"): Row => ({ id: domain, tenantId: "t1", domain, status, isSubdomain: false, pollCount: 0, lastError: null, verifiedAt: null, tenant: { slug: "acme", status: tenantStatus } });

beforeEach(() => { rows.length = 0; checks.clear(); kvSet.mockClear(); });

describe("pollDomainsOnce", () => {
  it("pending_dns -> verifying: no KV write", async () => {
    rows.push(mk("a.example.com")); checks.set("a.example.com", { status: "verifying" });
    const r = await pollDomainsOnce();
    expect(rows[0]!.status).toBe("verifying");
    expect(r.changes).toEqual([{ domain: "a.example.com", from: "pending_dns", to: "verifying" }]);
    expect(kvSet).not.toHaveBeenCalled();
  });
  it("verifying -> active: writes KV host record exactly once with tenant, slug, status", async () => {
    rows.push(mk("a.example.com", "verifying")); checks.set("a.example.com", { status: "active" });
    await pollDomainsOnce();
    expect(rows[0]!.status).toBe("active");
    expect(rows[0]!.verifiedAt).toBeInstanceOf(Date);
    expect(kvSet).toHaveBeenCalledTimes(1);
    expect(kvSet).toHaveBeenCalledWith("a.example.com", { tenantId: "t1", slug: "acme", status: "active" });
  });
  it("-> failed: records error, never writes KV", async () => {
    rows.push(mk("fail.example.com")); checks.set("fail.example.com", { status: "failed", error: "dns" });
    await pollDomainsOnce();
    expect(rows[0]).toMatchObject({ status: "failed", lastError: "dns" });
    expect(kvSet).not.toHaveBeenCalled();
  });
  it("active and failed domains are terminal: not polled again", async () => {
    rows.push(mk("a.example.com", "active"), mk("b.example.com", "failed"));
    const r = await pollDomainsOnce();
    expect(r.checked).toBe(0);
    expect(kvSet).not.toHaveBeenCalled();
  });
  it("built-in subdomains are never polled", async () => {
    const s = mk("x.platform.localtest.me"); s.isSubdomain = true; rows.push(s);
    expect((await pollDomainsOnce()).checked).toBe(0);
  });
  it("provider error is transient: status unchanged, no KV, other domains still processed", async () => {
    rows.push(mk("boom.example.com"), mk("ok.example.com"));
    checks.set("boom.example.com", new Error("vercel 500")); checks.set("ok.example.com", { status: "active" });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await pollDomainsOnce();
    expect(rows[0]!.status).toBe("pending_dns");
    expect(rows[1]!.status).toBe("active");
    expect(kvSet).toHaveBeenCalledTimes(1);
  });
  it("full path over several cycles", async () => {
    rows.push(mk("a.example.com"));
    const seq = ["verifying", "verifying", "active"];
    const seen: string[] = [];
    for (const s of seq) { checks.set("a.example.com", { status: s }); await pollDomainsOnce(); seen.push(rows[0]!.status); }
    expect(seen).toEqual(["verifying", "verifying", "active"]);
    expect(kvSet).toHaveBeenCalledTimes(1);
  });
  it("does not regress: second poll after active does nothing", async () => {
    rows.push(mk("a.example.com", "verifying")); checks.set("a.example.com", { status: "active" });
    await pollDomainsOnce(); await pollDomainsOnce();
    expect(kvSet).toHaveBeenCalledTimes(1);
  });
});

describe("normalizeDomain", () => {
  it("lowercases, trims, strips trailing dot", () => expect(normalizeDomain("  Book.Partner.COM. ")).toBe("book.partner.com"));
  it.each(["", "x", "a..b.com", "-a.com", "http://a.com", "a.com/path", "a b.com", "a.c", "localhost"])("rejects %j", (d) => expect(() => normalizeDomain(d)).toThrow());
  it("refuses platform-root subdomains (provisioned automatically)", () => {
    expect(() => normalizeDomain("evil.platform.localtest.me")).toThrow();
    expect(() => normalizeDomain("platform.localtest.me")).toThrow();
  });
});
