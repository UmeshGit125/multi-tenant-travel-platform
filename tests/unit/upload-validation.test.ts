// OB-2 / OB-3: type + size checks, resize, per-tenant key paths.
import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { sniffMime, sanitizeSvg, processUpload, tenantPrefix, assertTenantKey, ASSET_RULES, UploadError } from "../../apps/web/src/server/storage";

const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#336699" } }).png().toBuffer();
const jpg = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#996633" } }).jpeg().toBuffer();
const T1 = "11111111-1111-1111-1111-111111111111";
const T2 = "22222222-2222-2222-2222-222222222222";

describe("sniffMime (client-declared type never trusted)", () => {
  it("detects png/jpeg/webp/svg/woff2/woff", async () => {
    expect(sniffMime(await png(4, 4))).toBe("image/png");
    expect(sniffMime(await jpg(4, 4))).toBe("image/jpeg");
    expect(sniffMime(await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).webp().toBuffer())).toBe("image/webp");
    expect(sniffMime(Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe("image/svg+xml");
    expect(sniffMime(Buffer.from("wOF2xxxxxxxx"))).toBe("font/woff2");
    expect(sniffMime(Buffer.from("wOFFxxxxxxxx"))).toBe("font/woff");
  });
  it("rejects executables, html, text, empty", () => {
    for (const b of [Buffer.from("MZ\x90\x00"), Buffer.from("<html><script>alert(1)</script></html>"), Buffer.from("hello"), Buffer.alloc(0), Buffer.from("#!/bin/sh\nrm -rf /")]) expect(sniffMime(b)).toBeNull();
  });
});

describe("processUpload", () => {
  it("rejects empty file (422)", async () => {
    await expect(processUpload("logo", Buffer.alloc(0))).rejects.toMatchObject({ status: 422 });
  });
  it("rejects disallowed type with 415 (html renamed to .png)", async () => {
    await expect(processUpload("logo", Buffer.from("<html></html>"))).rejects.toMatchObject({ status: 415 });
  });
  it("rejects fonts as logo and images as font (415)", async () => {
    await expect(processUpload("logo", Buffer.from("wOF2abcdefgh"))).rejects.toMatchObject({ status: 415 });
    await expect(processUpload("font", await png(4, 4))).rejects.toMatchObject({ status: 415 });
  });
  it("rejects oversize with 413 for each kind", async () => {
    for (const k of Object.keys(ASSET_RULES) as (keyof typeof ASSET_RULES)[]) {
      const big = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(ASSET_RULES[k].maxBytes + 1)]);
      await expect(processUpload(k, big)).rejects.toMatchObject({ status: 413 });
    }
  });
  it("logo wider than 512px is resized down to 512 and re-encoded to webp", async () => {
    const out = await processUpload("logo", await png(1600, 400));
    const m = await sharp(out.body).metadata();
    expect(m.width).toBe(512);
    expect(m.format).toBe("webp");
    expect(out.contentType).toBe("image/webp");
  });
  it("hero is capped at 2000px; small images are not enlarged", async () => {
    expect((await sharp((await processUpload("hero", await jpg(3000, 1000))).body).metadata()).width).toBe(2000);
    expect((await sharp((await processUpload("logo", await png(100, 50))).body).metadata()).width).toBe(100);
  });
  it("favicon is capped at 128px png", async () => {
    const out = await processUpload("favicon", await png(512, 512));
    const m = await sharp(out.body).metadata();
    expect([m.width, m.format]).toEqual([128, "png"]);
  });
  it("jpeg is not accepted for favicon (415)", async () => {
    await expect(processUpload("favicon", await jpg(16, 16))).rejects.toMatchObject({ status: 415 });
  });
  it("corrupt image with valid magic bytes -> 422", async () => {
    const bad = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("garbage-not-a-real-png")]);
    await expect(processUpload("logo", bad)).rejects.toBeInstanceOf(UploadError);
  });
  it("fonts pass through unchanged", async () => {
    const f = Buffer.concat([Buffer.from("wOF2"), Buffer.alloc(100)]);
    const out = await processUpload("font", f);
    expect(out.body.equals(f)).toBe(true);
    expect(out.ext).toBe("woff2");
  });
  it("SVG is sanitised: scripts, handlers, javascript: links, foreignObject removed", async () => {
    const evil = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><foreignObject><div/></foreignObject><circle r="4" onclick="x()"/></a></svg>';
    const out = (await processUpload("logo", Buffer.from(evil))).body.toString();
    expect(out).not.toMatch(/<script|onload|onclick|javascript:|foreignObject/i);
    expect(out).toContain("<circle");
  });
  it("sanitizeSvg leaves benign svg intact", () => expect(sanitizeSvg('<svg><rect width="1"/></svg>')).toBe('<svg><rect width="1"/></svg>'));
});

describe("per-tenant storage keys (cross-tenant isolation)", () => {
  it("prefix is tenants/<id>/", () => expect(tenantPrefix(T1)).toBe(`tenants/${T1}/`));
  it("invalid tenant ids are refused", () => { for (const bad of ["", "../x", "a/b", "x".repeat(36)]) expect(() => tenantPrefix(bad)).toThrow(); });
  it("accepts keys under own prefix", () => expect(assertTenantKey(T1, `tenants/${T1}/logo/a.webp`)).toBe(`tenants/${T1}/logo/a.webp`));
  it("rejects another tenant's key, traversal and double-slash", () => {
    for (const k of [`tenants/${T2}/logo/a.webp`, `tenants/${T1}/../${T2}/a.webp`, `tenants/${T1}//x`, "logo/a.webp", `tenants/${T1}`]) expect(() => assertTenantKey(T1, k), k).toThrow(UploadError);
  });
});
