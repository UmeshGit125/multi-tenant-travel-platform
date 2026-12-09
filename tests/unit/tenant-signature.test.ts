import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { signTenant, verifyTenantSig, verifiedTenantId, stripTenantHeaders, hostnameOf, H_TENANT_ID, H_TENANT_SIG, H_REQUEST_ID } from "../../apps/web/src/server/edge/sign";

const S = "unit-secret";
const TID = "6f1c1b0e-1d3a-4d3e-9a0e-0a0b0c0d0e0f";
const RID = "req-123";

describe("tenant header signature (MT-5)", () => {
  it("is HMAC-SHA256(tenantId + requestId, secret) hex", async () => {
    expect(await signTenant(TID, RID, S)).toBe(createHmac("sha256", S).update(TID + RID).digest("hex"));
  });
  it("verifies a good signature", async () => expect(await verifyTenantSig(TID, RID, await signTenant(TID, RID, S), S)).toBe(true));
  it("rejects tampered tenant id", async () => expect(await verifyTenantSig("6f1c1b0e-1d3a-4d3e-9a0e-000000000000", RID, await signTenant(TID, RID, S), S)).toBe(false));
  it("rejects tampered request id (replay on another request)", async () => expect(await verifyTenantSig(TID, "req-999", await signTenant(TID, RID, S), S)).toBe(false));
  it("rejects wrong secret", async () => expect(await verifyTenantSig(TID, RID, await signTenant(TID, RID, "other"), S)).toBe(false));
  it("rejects truncated / empty / non-hex signatures", async () => {
    const sig = await signTenant(TID, RID, S);
    for (const bad of ["", sig.slice(0, -2), sig + "00", "zz".repeat(32)]) expect(await verifyTenantSig(TID, RID, bad, S)).toBe(false);
  });
  it("rejects empty parts", async () => {
    expect(await verifyTenantSig("", RID, "x", S)).toBe(false);
    expect(await verifyTenantSig(TID, "", "x", S)).toBe(false);
  });
  it("concatenation ambiguity: (a,bc) vs (ab,c) are distinguished only if ids are fixed-length uuids", async () => {
    // documents the scheme: tenantId is a uuid (fixed length) so tid+rid is unambiguous
    expect(TID).toHaveLength(36);
  });
  it("verifiedTenantId returns id only for a valid signature", async () => {
    const h = new Headers({ [H_TENANT_ID]: TID, [H_REQUEST_ID]: RID, [H_TENANT_SIG]: await signTenant(TID, RID, S) });
    expect(await verifiedTenantId(h, S)).toBe(TID);
    h.set(H_TENANT_ID, "6f1c1b0e-1d3a-4d3e-9a0e-aaaaaaaaaaaa");
    expect(await verifiedTenantId(h, S)).toBeNull();
    expect(await verifiedTenantId(new Headers(), S)).toBeNull();
    expect(await verifiedTenantId(new Headers({ [H_TENANT_ID]: TID }), S)).toBeNull();
  });
  it("stripTenantHeaders removes every client-suppliable tenant header", () => {
    const h = new Headers({ "x-tenant-id": "evil", "X-Tenant-Sig": "evil", "x-tenant-slug": "evil", "x-request-id": "evil", accept: "text/html" });
    stripTenantHeaders(h);
    expect([...h.keys()]).toEqual(["accept"]);
  });
  it("hostnameOf normalises port, case, trailing dot, proxies lists", () => {
    expect(hostnameOf("ACME.platform.localtest.me:3000")).toBe("acme.platform.localtest.me");
    expect(hostnameOf("a.test., b.test")).toBe("a.test");
    expect(hostnameOf(null)).toBe("");
  });
});
