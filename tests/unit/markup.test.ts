// TH-6: markup rules (percentage | fixed) by module; rule used is returned so it can be stored on the booking.
// CONTRACT REQUESTED (see NOTES/testing-to-lead.md): `applyMarkup` exported from @wl/config:
//   applyMarkup(baseAmount: number, rules: MarkupRule[], module: ModuleKey): { base, markup, total, rule: MarkupRule | null }
// Amounts are rounded to 2 decimals (half away from zero). Inactive/other-module rules are ignored.
import { describe, it, expect } from "vitest";
import * as cfg from "@wl/config";

const apply = (cfg as unknown as { applyMarkup?: (b: number, r: unknown[], m: string) => { base: number; markup: number; total: number; rule: unknown } }).applyMarkup;
const R = (module: string, type: string, value: number, extra = {}) => ({ module, type, value, ...extra });

describe("markup math (TH-6)", () => {
  it("applyMarkup is exported by @wl/config", () => expect(apply, "applyMarkup missing from @wl/config").toBeTypeOf("function"));
  const f = (...a: Parameters<NonNullable<typeof apply>>) => apply!(...a);
  it("percentage", () => expect(f(200, [R("flights", "percentage", 5)], "flights")).toMatchObject({ base: 200, markup: 10, total: 210 }));
  it("fractional percentage rounds to cents", () => expect(f(99.99, [R("flights", "percentage", 8.5)], "flights")).toMatchObject({ markup: 8.5, total: 108.49 }));
  it("fixed amount", () => expect(f(55, [R("trains", "fixed", 3, { currency: "USD" })], "trains")).toMatchObject({ markup: 3, total: 58 }));
  it("only the rule for the requested module applies", () => expect(f(100, [R("flights", "percentage", 5), R("trains", "fixed", 3)], "trains")).toMatchObject({ markup: 3, total: 103 }));
  it("no rule -> zero markup and null rule", () => expect(f(100, [R("flights", "percentage", 5)], "planner")).toMatchObject({ markup: 0, total: 100, rule: null }));
  it("returns the rule used (stored on booking)", () => expect(f(100, [R("flights", "percentage", 5)], "flights").rule).toMatchObject({ module: "flights", type: "percentage", value: 5 }));
  it("zero value and zero base", () => { expect(f(100, [R("flights", "percentage", 0)], "flights").total).toBe(100); expect(f(0, [R("flights", "fixed", 5)], "flights").total).toBe(5); });
  it("never produces negative markup / NaN", () => { const r = f(100, [R("flights", "percentage", 5)], "flights"); expect(Number.isFinite(r.total)).toBe(true); expect(r.markup).toBeGreaterThanOrEqual(0); });
  it("float safety: 0.1 + 0.2 style", () => expect(f(0.1, [R("flights", "fixed", 0.2)], "flights").total).toBe(0.3));
});
