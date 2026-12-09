import { z } from "zod";
import { DEFAULT_CONFIG, tenantConfigSchema, validateTenantConfig, type HostRecord, type TenantConfig } from "@wl/config";
import { issueInvite } from "@wl/auth";
import { adminRead, withAdmin, withTenant, Prisma, type AdminActor, type Tx } from "@wl/db";
import { env } from "./env";
import { setHostRecord } from "./kv";
import { err } from "./http";
import { invalidateTenantConfig } from "./tenant";
import { brandFor, inviteEmail, sendMail } from "./email";

export const RESERVED_SLUGS = new Set(["admin", "api", "www", "app", "platform", "_next", "static", "assets", "login", "signup", "mail"]);
export const slugSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/, "slug must be 3-32 chars: lowercase letters, digits, hyphens");

/** Public origin for a tenant host (dev serves http on :3000; prod is https). */
export function originFor(host: string): string {
  if (env.isProd) return `https://${host}`;
  const port = process.env.PUBLIC_DEV_PORT ?? "3000";
  return `http://${host}:${port}`;
}

/** Origin the visitor used (Host is already validated against the host map by middleware). */
export function originOfRequest(req: Request): string {
  const trusted = process.env.TRUST_PROXY_HEADERS === "1" || !!process.env.VERCEL;
  const host = ((trusted ? req.headers.get("x-forwarded-host") : null) ?? req.headers.get("host") ?? "").split(",")[0]!.trim().toLowerCase();
  const proto = (trusted ? req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() : undefined) ?? (env.isProd ? "https" : "http");
  return `${proto}://${host}`;
}

const isUniqueViolation = (e: unknown): boolean => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function createTenant(actor: AdminActor, input: { name: string; slug: string; adminEmail: string }, requestOrigin?: string) {
  if (RESERVED_SLUGS.has(input.slug)) throw err.invalid("slug is reserved");
  const subdomain = `${input.slug}.${env.platformRootDomain}`;
  const config = DEFAULT_CONFIG(input.name);
  const audited: AdminActor = { ...actor };
  let created;
  try {
    created = await withAdmin(audited, "tenant.create", async (tx) => {
      const tenant = await tx.tenant.create({ data: { slug: input.slug, name: input.name, status: "active" } });
      audited.tenantId = tenant.id;
      await tx.tenantConfig.create({ data: { tenantId: tenant.id, version: config.version, config } });
      await tx.tenantDomain.create({
        data: { tenantId: tenant.id, domain: subdomain, isSubdomain: true, status: "active", verifiedAt: new Date() },
      });
      const invite = await issueInvite(tx, { tenantId: tenant.id, email: input.adminEmail, role: "agency_admin" });
      return { tenant, invite };
    }, { target: input.slug, meta: { adminEmail: input.adminEmail } });
  } catch (e) {
    if (isUniqueViolation(e)) throw err.conflict(`tenant slug "${input.slug}" already exists`);
    throw e;
  }
  const { tenant, invite } = created;
  const rec: HostRecord = { tenantId: tenant.id, slug: tenant.slug, status: "active" };
  await setHostRecord(subdomain, rec);
  const reqUrl = requestOrigin ? new URL(requestOrigin) : null;
  const base = reqUrl && !env.isProd ? `${reqUrl.protocol}//${subdomain}${reqUrl.port ? `:${reqUrl.port}` : ""}` : originFor(subdomain);
  const url = `${base}/accept-invite?token=${invite.token}`;
  await sendMail(inviteEmail(brandFor(config, subdomain), input.adminEmail, url, "Agency Admin", tenant.id));
  return { tenant, subdomain, inviteToken: invite.token };
}

export async function getTenantAdmin(id: string) {
  return adminRead((tx) => tx.tenant.findUnique({ where: { id }, include: { domains: true, config: true } }));
}

export async function listTenantsAdmin() {
  return adminRead((tx) => tx.tenant.findMany({ orderBy: { createdAt: "desc" }, include: { domains: { select: { domain: true, status: true } } } }));
}

/** Re-publishes every active domain's KV record with the tenant's current status. */
export async function syncHostRecords(tenantId: string): Promise<void> {
  const rows = await adminRead(async (tx) => ({
    tenant: await tx.tenant.findUnique({ where: { id: tenantId } }),
    domains: await tx.tenantDomain.findMany({ where: { tenantId, status: "active" } }),
  }));
  if (!rows.tenant) return;
  for (const d of rows.domains) {
    await setHostRecord(d.domain, { tenantId, slug: rows.tenant.slug, status: rows.tenant.status });
  }
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Deep merge for objects; arrays and scalars replace. */
export function deepMerge(base: Json, patch: Json): Json {
  const out: Json = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = isObj(v) && isObj(base[k]) ? deepMerge(base[k] as Json, v) : v;
  }
  return out;
}

/** Partial config body accepted by PATCH endpoints; `version` is server-controlled. */
export const configPatchSchema = z.record(z.unknown()).refine((p) => !("version" in p), "version is managed by the server");

function assertOwnAssets(cfg: TenantConfig, tenantId: string): void {
  const prefix = `${env.cdnBaseUrl}/tenants/${tenantId}/`;
  for (const [field, url] of [["logoUrl", cfg.brand.logoUrl], ["faviconUrl", cfg.brand.faviconUrl], ["heroImageUrl", cfg.brand.heroImageUrl]] as const) {
    if (url && !url.startsWith(prefix)) throw err.invalid(`brand.${field} must be an asset uploaded for this tenant`);
  }
}

/**
 * Validates + merges + persists a config patch on the given transaction. Bumps version,
 * syncs the markup_rules table. Caller invalidates the cache after commit.
 */
export async function applyConfigPatch(tx: Tx, tenantId: string, patch: Json, opts: { restrictAssets: boolean }): Promise<TenantConfig> {
  const row = await tx.tenantConfig.findUnique({ where: { tenantId } });
  if (!row) throw err.notFound("tenant config not found");
  const current = tenantConfigSchema.parse(row.config);
  const merged = deepMerge(current as unknown as Json, patch);
  merged.version = current.version + 1;
  let next: TenantConfig;
  try {
    next = validateTenantConfig(merged);
  } catch (e) {
    if (e instanceof z.ZodError) throw e;
    throw err.invalid(e instanceof Error ? e.message : "invalid config");
  }
  if (opts.restrictAssets) assertOwnAssets(next, tenantId);
  await tx.tenantConfig.update({ where: { tenantId }, data: { config: next, version: next.version } });
  if ("markupRules" in patch) {
    await tx.markupRule.deleteMany({ where: { tenantId } });
    if (next.markupRules.length) {
      await tx.markupRule.createMany({
        data: next.markupRules.map((m) => ({ tenantId, module: m.module, type: m.type, value: m.value, currency: m.currency ?? null })),
      });
    }
  }
  return next;
}

/** Agency Admin path (app role + RLS). */
export async function updateOwnConfig(tenantId: string, actor: { id: string; role: string }, patch: Json): Promise<TenantConfig> {
  const next = await withTenant(tenantId, async (tx) => {
    const cfg = await applyConfigPatch(tx, tenantId, patch, { restrictAssets: true });
    await tx.auditLog.create({
      data: { tenantId, actor: actor.id, actorRole: actor.role, action: "config.update", target: tenantId, meta: { keys: Object.keys(patch), version: cfg.version } },
    });
    return cfg;
  });
  await invalidateTenantConfig(tenantId);
  return next;
}

export const adminPatchSchema = z.object({
  status: z.enum(["active", "suspended"]).optional(),
  name: z.string().min(1).max(120).optional(),
  config: configPatchSchema.optional(),
}).strict().refine((b) => b.status || b.name || b.config, "provide status, name or config");

/** Super Admin path (audited). */
export async function patchTenantAdmin(actor: AdminActor, id: string, body: z.infer<typeof adminPatchSchema>) {
  const exists = await adminRead((tx) => tx.tenant.findUnique({ where: { id } }));
  if (!exists) throw err.notFound("tenant not found");
  const action = body.status === "suspended" ? "tenant.suspend" : body.status === "active" && exists.status !== "active" ? "tenant.activate" : "tenant.update";
  const result = await withAdmin({ ...actor, tenantId: id }, action, async (tx) => {
    const tenant = await tx.tenant.update({
      where: { id }, data: { ...(body.status ? { status: body.status } : {}), ...(body.name ? { name: body.name } : {}) },
    });
    const config = body.config ? await applyConfigPatch(tx, id, body.config, { restrictAssets: false }) : null;
    return { tenant, config };
  }, { target: id, meta: { status: body.status ?? null, name: body.name ?? null, configKeys: body.config ? Object.keys(body.config) : [] } });
  await syncHostRecords(id);
  await invalidateTenantConfig(id);
  return result;
}
