import { describe, it, expect } from "vitest";
import {
  tenantConfigSchema, validateTenantConfig, contrastRatio, DEFAULT_CONFIG,
  hostRecordSchema, markupRuleSchema, ROLES, ACTIONS, MODULE_KEYS, DOMAIN_STATUSES,
} from "@wl/config";

const base = () => structuredClone(DEFAULT_CONFIG("Acme"));

describe("tenantConfigSchema", () => {
  it("accepts DEFAULT_CONFIG", () => {
    expect(tenantConfigSchema.safeParse(base()).success).toBe(true);
    expect(() => validateTenantConfig(base())).not.toThrow();
  });
  it("applies defaults for optional sections", () => {
    const { markupRules: _m, seo: _s, legal: _l, ...rest } = base();
    const parsed = tenantConfigSchema.parse(rest);
    expect(parsed.markupRules).toEqual([]);
    expect(parsed.seo).toEqual({ title: "", description: "" });
    expect(parsed.legal).toEqual({ termsMd: null, privacyMd: null });
    expect(parsed.brand.radius).toBe("8px");
    expect(parsed.brand.heroImageUrl).toBeNull();
  });
  it.each([
    ["bad hex (3 digit)", (c: any) => (c.brand.colors.primary = "#fff")],
    ["bad hex (named)", (c: any) => (c.brand.colors.accent = "red")],
    ["bad hex (no #)", (c: any) => (c.brand.colors.bg = "ffffff")],
    ["empty brand name", (c: any) => (c.brand.name = "")],
    ["version 0", (c: any) => (c.version = 0)],
    ["version float", (c: any) => (c.version = 1.5)],
    ["logo not URL", (c: any) => (c.brand.logoUrl = "not a url")],
    ["missing modules key", (c: any) => delete c.modules.flights],
    ["module not boolean", (c: any) => (c.modules.trains = "yes")],
    ["empty font", (c: any) => (c.brand.fonts.body = "")],
    ["negative markup", (c: any) => (c.markupRules = [{ module: "flights", type: "percentage", value: -1 }])],
    ["unknown markup module", (c: any) => (c.markupRules = [{ module: "hotels", type: "fixed", value: 1 }])],
    ["unknown markup type", (c: any) => (c.markupRules = [{ module: "flights", type: "other", value: 1 }])],
    ["missing email", (c: any) => delete c.email],
  ])("rejects %s", (_n, mut) => {
    const c: any = base();
    mut(c);
    expect(tenantConfigSchema.safeParse(c).success).toBe(false);
  });
  it("accepts URL logo and favicon", () => {
    const c = base();
    c.brand.logoUrl = "http://localhost:9100/wl-assets/tenants/x/logo.png";
    c.brand.faviconUrl = "https://cdn.example.com/f.ico";
    expect(tenantConfigSchema.safeParse(c).success).toBe(true);
  });
});

describe("contrast check", () => {
  it("black on white is 21:1", () => expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1));
  it("is symmetric", () => expect(contrastRatio("#123456", "#fedcba")).toBeCloseTo(contrastRatio("#fedcba", "#123456"), 6));
  it("same color is 1:1", () => expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5));
  it("#767676 on white is the AA boundary (~4.54)", () => expect(contrastRatio("#767676", "#ffffff")).toBeGreaterThan(4.5));
  it("#777777 on white fails AA (<4.5)", () => expect(contrastRatio("#777777", "#ffffff")).toBeLessThan(4.5));
  it("validateTenantConfig rejects low contrast text/bg", () => {
    const c = base();
    c.brand.colors.text = "#cccccc";
    c.brand.colors.bg = "#ffffff";
    expect(() => validateTenantConfig(c)).toThrow(/contrast/i);
  });
  it("validateTenantConfig accepts dark theme with enough contrast", () => {
    const c = base();
    c.brand.colors.text = "#f5f5f5";
    c.brand.colors.bg = "#0b1020";
    expect(() => validateTenantConfig(c)).not.toThrow();
  });
  it("validateTenantConfig surfaces schema errors", () => {
    const c: any = base();
    c.brand.colors.primary = "nope";
    expect(() => validateTenantConfig(c)).toThrow();
  });
});

describe("misc config exports", () => {
  it("host record requires uuid + known status", () => {
    expect(hostRecordSchema.safeParse({ tenantId: "6f1c1b0e-1d3a-4d3e-9a0e-0a0b0c0d0e0f", slug: "acme", status: "active" }).success).toBe(true);
    expect(hostRecordSchema.safeParse({ tenantId: "x", slug: "acme", status: "active" }).success).toBe(false);
    expect(hostRecordSchema.safeParse({ tenantId: "6f1c1b0e-1d3a-4d3e-9a0e-0a0b0c0d0e0f", slug: "acme", status: "deleted" }).success).toBe(false);
  });
  it("markup rule currency must be 3 letters", () => {
    expect(markupRuleSchema.safeParse({ module: "flights", type: "fixed", value: 5, currency: "USD" }).success).toBe(true);
    expect(markupRuleSchema.safeParse({ module: "flights", type: "fixed", value: 5, currency: "US" }).success).toBe(false);
  });
  it("enumerations are as per PRD", () => {
    expect([...ROLES]).toEqual(["super_admin", "agency_admin", "agent", "traveler"]);
    expect([...MODULE_KEYS]).toEqual(["flights", "trains", "planner"]);
    expect([...DOMAIN_STATUSES]).toEqual(["pending_dns", "verifying", "active", "failed"]);
    expect(ACTIONS.length).toBeGreaterThan(10);
  });
});
