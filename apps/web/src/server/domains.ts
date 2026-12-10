import { withAdmin, adminRead, type AdminActor } from "@wl/db";
import type { DomainStatus } from "@wl/config";
import { env } from "./env";
import { ApiError, err } from "./http";
import { deleteHostRecord, setHostRecord } from "./kv";
import { vercelClient, mockVercel, type DnsRecord } from "./vercel";
import { brandFor, domainStatusEmail, sendMail } from "./email";
import { tenantConfigSchema } from "@wl/config";

const HOSTNAME_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function normalizeDomain(input: string): string {
  const d = input.trim().toLowerCase().replace(/\.$/, "");
  if (!HOSTNAME_RE.test(d)) throw err.invalid("domain must be a valid hostname, e.g. book.partner.com");
  const root = env.platformRootDomain;
  if (d === root || d.endsWith(`.${root}`)) throw err.invalid(`subdomains of ${root} are provisioned automatically`);
  return d;
}

export interface DomainView {
  domain: string;
  status: DomainStatus;
  dnsRecords: DnsRecord[];
  lastError: string | null;
  verifiedAt: Date | null;
  isSubdomain: boolean;
}

const view = (d: { domain: string; status: DomainStatus; dnsRecords: unknown; lastError: string | null; verifiedAt: Date | null; isSubdomain: boolean }): DomainView => ({
  domain: d.domain, status: d.status, dnsRecords: d.dnsRecords as DnsRecord[], lastError: d.lastError, verifiedAt: d.verifiedAt, isSubdomain: d.isSubdomain,
});

async function assertTenant(tenantId: string) {
  const t = await adminRead((tx) => tx.tenant.findUnique({ where: { id: tenantId } }));
  if (!t) throw err.notFound("tenant not found");
  return t;
}

export async function addDomain(actor: AdminActor, tenantId: string, rawDomain: string): Promise<DomainView> {
  const domain = normalizeDomain(rawDomain);
  await assertTenant(tenantId);
  const taken = await adminRead((tx) => tx.tenantDomain.findUnique({ where: { domain } }));
  if (taken) throw err.conflict(`domain ${domain} is already registered`);
  let dnsRecords: DnsRecord[];
  try {
    ({ dnsRecords } = await vercelClient().addDomain(domain));
  } catch (e) {
    throw new ApiError(502, "upstream_error", e instanceof Error ? e.message : "domain provider failed");
  }
  const row = await withAdmin({ ...actor, tenantId }, "domain.add", (tx) =>
    tx.tenantDomain.create({ data: { tenantId, domain, status: "pending_dns", dnsRecords } }), { target: domain });
  return view(row);
}

export async function listDomains(tenantId: string): Promise<DomainView[]> {
  await assertTenant(tenantId);
  const rows = await adminRead((tx) => tx.tenantDomain.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } }));
  return rows.map(view);
}

export async function getDomain(tenantId: string, domain: string): Promise<DomainView> {
  const row = await adminRead((tx) => tx.tenantDomain.findFirst({ where: { tenantId, domain: domain.toLowerCase() } }));
  if (!row) throw err.notFound("domain not found");
  return view(row);
}

export async function removeDomain(actor: AdminActor, tenantId: string, domain: string): Promise<void> {
  const d = domain.toLowerCase();
  const row = await adminRead((tx) => tx.tenantDomain.findFirst({ where: { tenantId, domain: d } }));
  if (!row) throw err.notFound("domain not found");
  if (row.isSubdomain) throw err.invalid("the platform subdomain cannot be removed");
  await vercelClient().removeDomain(d);
  await deleteHostRecord(d);
  await withAdmin({ ...actor, tenantId }, "domain.remove", (tx) => tx.tenantDomain.delete({ where: { id: row.id } }), { target: d });
}

async function notifyTenantAdmins(tenantId: string, domain: string, ok: boolean): Promise<void> {
  const rows = await adminRead(async (tx) => ({
    cfg: await tx.tenantConfig.findUnique({ where: { tenantId } }),
    admins: await tx.membership.findMany({ where: { tenantId, role: "agency_admin" }, include: { user: true } }),
  }));
  if (!rows.cfg) return;
  const brand = brandFor(tenantConfigSchema.parse(rows.cfg.config), domain);
  for (const m of rows.admins) await sendMail(domainStatusEmail(brand, m.user.email, domain, ok, tenantId));
}

export interface PollResult { domain: string; from: DomainStatus; to: DomainStatus }

/** One poll cycle (MT-7). Writes host:<domain> to KV only when the domain becomes active. */
export async function pollDomainsOnce(): Promise<{ checked: number; changes: PollResult[] }> {
  const pending = await adminRead((tx) =>
    tx.tenantDomain.findMany({ where: { isSubdomain: false, status: { in: ["pending_dns", "verifying"] } }, include: { tenant: true } }));
  const changes: PollResult[] = [];
  const system: AdminActor = { id: "system:domain-poll", role: "system" };

  for (const d of pending) {
    let check;
    try { check = await vercelClient().checkDomain(d.domain); } catch (e) {
      console.error("[domain-poll] check failed", d.domain, e);
      continue; // transient provider error: try again next cycle
    }
    const next = check.status;
    await withAdmin({ ...system, tenantId: d.tenantId }, "domain.poll", (tx) =>
      tx.tenantDomain.update({
        where: { id: d.id },
        data: {
          status: next, pollCount: { increment: 1 }, lastError: check.error ?? null,
          ...(next === "active" ? { verifiedAt: new Date() } : {}),
        },
      }), { target: d.domain, meta: { from: d.status, to: next } });

    if (next === "active") {
      await setHostRecord(d.domain, { tenantId: d.tenantId, slug: d.tenant.slug, status: d.tenant.status });
      await notifyTenantAdmins(d.tenantId, d.domain, true).catch(() => undefined);
    } else if (next === "failed") {
      await notifyTenantAdmins(d.tenantId, d.domain, false).catch(() => undefined);
    }
    if (next !== d.status) changes.push({ domain: d.domain, from: d.status, to: next });
  }
  return { checked: pending.length, changes };
}

/** Mock-only: mark a domain as DNS-verified; then run a poll cycle so the status updates immediately. */
export async function mockVerifyDomain(domain: string) {
  const mock = env.isProd ? null : mockVercel();
  if (!mock) throw err.notFound("mock Vercel is not enabled (VERCEL_MODE=real)");
  const d = domain.toLowerCase();
  if (!(await mock.verifyNow(d))) throw err.notFound("domain is not registered with the mock Vercel client");
  const poll = await pollDomainsOnce();
  const row = await adminRead((tx) => tx.tenantDomain.findUnique({ where: { domain: d } }));
  return { domain: d, status: row?.status ?? null, poll };
}
