import { z } from "zod";

export const ROLES = ["super_admin", "agency_admin", "agent", "traveler"] as const;
export type Role = (typeof ROLES)[number];

export const MODULE_KEYS = ["flights", "trains", "planner"] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

export const ACTIONS = [
  "tenant:create", "tenant:suspend", "tenant:read", "tenant:config:edit", "domain:manage",
  "audit:read", "markup:edit", "agent:invite", "agent:remove", "booking:create",
  "booking:read:tenant", "booking:read:own", "profile:read:own", "asset:upload",
] as const;
export type Action = (typeof ACTIONS)[number];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "must be a 6-digit hex color");

export const markupRuleSchema = z.object({
  module: z.enum(MODULE_KEYS),
  type: z.enum(["percentage", "fixed"]),
  value: z.number().nonnegative(),
  currency: z.string().length(3).optional(),
});

export const tenantConfigSchema = z.object({
  version: z.number().int().positive(),
  brand: z.object({
    name: z.string().min(1),
    logoUrl: z.string().url().nullable(),
    faviconUrl: z.string().url().nullable(),
    heroImageUrl: z.string().url().nullable().default(null),
    colors: z.object({ primary: hex, secondary: hex, accent: hex, bg: hex, text: hex }),
    fonts: z.object({ body: z.string().min(1), heading: z.string().min(1) }),
    radius: z.string().default("8px"),
  }),
  email: z.object({ senderName: z.string().min(1), senderDomain: z.string().nullable() }),
  modules: z.object({ flights: z.boolean(), trains: z.boolean(), planner: z.boolean() }),
  markupRules: z.array(markupRuleSchema).default([]),
  seo: z.object({ title: z.string(), description: z.string() }).default({ title: "", description: "" }),
  legal: z.object({ termsMd: z.string().nullable(), privacyMd: z.string().nullable() }).default({ termsMd: null, privacyMd: null }),
});
export type TenantConfig = z.infer<typeof tenantConfigSchema>;

export const hostRecordSchema = z.object({
  tenantId: z.string().uuid(),
  slug: z.string(),
  status: z.enum(["active", "suspended", "pending"]),
});
export type HostRecord = z.infer<typeof hostRecordSchema>;

export const DOMAIN_STATUSES = ["pending_dns", "verifying", "active", "failed"] as const;
export type DomainStatus = (typeof DOMAIN_STATUSES)[number];

/** WCAG relative luminance contrast ratio (TH accessibility: checked on save). */
export function contrastRatio(a: string, b: string): number {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

export function validateTenantConfig(input: unknown) {
  const cfg = tenantConfigSchema.parse(input);
  const ratio = contrastRatio(cfg.brand.colors.text, cfg.brand.colors.bg);
  if (ratio < 4.5) throw new Error(`text/bg contrast ${ratio.toFixed(2)} is below WCAG AA 4.5`);
  return cfg;
}

export const DEFAULT_CONFIG = (name: string): TenantConfig => ({
  version: 1,
  brand: {
    name, logoUrl: null, faviconUrl: null, heroImageUrl: null,
    colors: { primary: "#0b5fff", secondary: "#1f2937", accent: "#f59e0b", bg: "#ffffff", text: "#111827" },
    fonts: { body: "Inter", heading: "Inter" }, radius: "8px",
  },
  email: { senderName: name, senderDomain: null },
  modules: { flights: true, trains: true, planner: false },
  markupRules: [], seo: { title: name, description: `Travel with ${name}` },
  legal: { termsMd: null, privacyMd: null },
});

export type MarkupRule = z.infer<typeof markupRuleSchema>;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** TH-6: apply the markup rule for a module; returns the rule used so it can be stored on the booking. */
export function applyMarkup(base: number, rules: MarkupRule[], module: ModuleKey) {
  const rule = rules.find((r) => r.module === module) ?? null;
  const raw = !rule ? 0 : rule.type === "percentage" ? (base * rule.value) / 100 : rule.value;
  const markup = Math.max(0, round2(raw));
  return { base, markup, total: round2(base + markup), rule };
}
