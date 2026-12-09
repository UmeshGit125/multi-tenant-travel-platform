import { headers } from "next/headers";
import { DEFAULT_CONFIG, tenantConfigSchema, type TenantConfig } from "@wl/config";
import { adminRead, withTenant } from "@wl/db";
import { env } from "./env";
import { configKey, metaKey, redis } from "./kv";
import { verifiedTenantId } from "./edge/sign";

export interface TenantInfo {
  id: string;
  slug: string;
  status: "active" | "suspended" | "pending";
  name: string;
}

const CONFIG_TTL_SECONDS = 60;
const META_TTL_SECONDS = 60;

/** Last-known-good copies so a KV *and* DB blip never falls back to another tenant's data. */
const g = globalThis as unknown as { __wlCfgStale?: Map<string, TenantConfig>; __wlMetaStale?: Map<string, TenantInfo> };
const cfgStale = (g.__wlCfgStale ??= new Map());
const metaStale = (g.__wlMetaStale ??= new Map());

/** Verified tenant id from signed middleware headers; client-supplied values are ignored. */
export async function getTenantId(h?: Headers): Promise<string | null> {
  const headerBag = h ?? (await headers());
  return verifiedTenantId(headerBag, env.tenantHeaderSecret);
}

export async function getTenantMeta(tenantId: string): Promise<TenantInfo | null> {
  try {
    const cached = await redis().get(metaKey(tenantId));
    if (cached) return JSON.parse(cached) as TenantInfo;
  } catch { /* KV down: fall through to DB */ }
  try {
    const t = await withTenant(tenantId, (tx) => tx.tenant.findUnique({ where: { id: tenantId } }));
    if (!t) return null;
    const info: TenantInfo = { id: t.id, slug: t.slug, status: t.status, name: t.name };
    metaStale.set(tenantId, info);
    await redis().set(metaKey(tenantId), JSON.stringify(info), "EX", META_TTL_SECONDS).catch(() => undefined);
    return info;
  } catch {
    return metaStale.get(tenantId) ?? null;
  }
}

/** The tenant for the current request (set by middleware), or null on platform/unknown hosts. */
export async function getTenant(h?: Headers): Promise<TenantInfo | null> {
  const id = await getTenantId(h);
  return id ? getTenantMeta(id) : null;
}

export async function requireTenant(h?: Headers): Promise<TenantInfo> {
  const t = await getTenant(h);
  if (!t) throw new TenantRequiredError();
  return t;
}

export class TenantRequiredError extends Error {
  constructor() { super("tenant could not be resolved for this request"); }
}

/** Tenant config, cached in KV for 60s (cleared on save). */
export async function getTenantConfig(tenantId: string): Promise<TenantConfig> {
  try {
    const cached = await redis().get(configKey(tenantId));
    if (cached) {
      const p = tenantConfigSchema.safeParse(JSON.parse(cached));
      if (p.success) return p.data;
    }
  } catch { /* KV down: read through */ }
  try {
    const row = await withTenant(tenantId, (tx) => tx.tenantConfig.findUnique({ where: { tenantId } }));
    const meta = row ? null : await getTenantMeta(tenantId);
    const cfg = row ? tenantConfigSchema.parse(row.config) : DEFAULT_CONFIG(meta?.name ?? "Travel");
    cfgStale.set(tenantId, cfg);
    await redis().set(configKey(tenantId), JSON.stringify(cfg), "EX", CONFIG_TTL_SECONDS).catch(() => undefined);
    return cfg;
  } catch (e) {
    const stale = cfgStale.get(tenantId);
    if (stale) return stale;
    throw e;
  }
}

export async function invalidateTenantConfig(tenantId: string): Promise<void> {
  cfgStale.delete(tenantId);
  metaStale.delete(tenantId);
  await redis().del(configKey(tenantId), metaKey(tenantId)).catch(() => undefined);
}

/** Looks a tenant up by slug (platform paths only; uses the admin read path since no tenant is set yet). */
export async function findTenantBySlug(slug: string) {
  return adminRead((tx) => tx.tenant.findUnique({ where: { slug } }));
}
