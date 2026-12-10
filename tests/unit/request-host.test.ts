// P0-1: x-forwarded-host must only be trusted behind a trusted proxy (TRUST_PROXY_HEADERS=1 or Vercel).
import { describe, it, expect, afterEach } from "vitest";
import { rawRequestHost, requestHost, trustsProxyHeaders } from "../../apps/web/src/server/edge/sign";

const h = (o: Record<string, string>) => new Headers(o);
const saved = { t: process.env.TRUST_PROXY_HEADERS, v: process.env.VERCEL };
afterEach(() => { process.env.TRUST_PROXY_HEADERS = saved.t; process.env.VERCEL = saved.v; if (saved.t === undefined) delete process.env.TRUST_PROXY_HEADERS; if (saved.v === undefined) delete process.env.VERCEL; });

describe("guarded request host (P0-1)", () => {
  it("ignores x-forwarded-host by default", () => {
    delete process.env.TRUST_PROXY_HEADERS; delete process.env.VERCEL;
    const headers = h({ host: "acme.platform.localtest.me:3100", "x-forwarded-host": "book.partner-b.localtest.me" });
    expect(trustsProxyHeaders()).toBe(false);
    expect(rawRequestHost(headers)).toBe("acme.platform.localtest.me:3100"); // port kept for self-calls
    expect(requestHost(headers)).toBe("acme.platform.localtest.me");
  });
  it("honours it with TRUST_PROXY_HEADERS=1", () => {
    process.env.TRUST_PROXY_HEADERS = "1"; delete process.env.VERCEL;
    expect(requestHost(h({ host: "internal", "x-forwarded-host": "Book.Partner-B.localtest.me" }))).toBe("book.partner-b.localtest.me");
  });
  it("honours it on Vercel", () => {
    delete process.env.TRUST_PROXY_HEADERS; process.env.VERCEL = "1";
    expect(rawRequestHost(h({ host: "x", "x-forwarded-host": "a.b.c" }))).toBe("a.b.c");
  });
});
