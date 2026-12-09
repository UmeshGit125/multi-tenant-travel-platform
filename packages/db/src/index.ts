import { Prisma } from "@prisma/client";
import { appClient, adminClient } from "./client";

export { disconnectAll } from "./client";
export { Prisma } from "@prisma/client";
export type { Tenant, TenantDomain, TenantConfig, User, Membership, MarkupRule, Booking, AuditLog, Invite } from "@prisma/client";

/** Transaction client handed to callbacks. */
export type Tx = Prisma.TransactionClient;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The ONLY way application code queries tenant data. Opens a transaction on the
 * app_user connection and sets app.tenant_id (transaction-local) so Postgres RLS
 * restricts every statement to this tenant.
 */
export async function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!UUID_RE.test(tenantId)) throw new Error("withTenant: tenantId must be a uuid");
  return appClient().$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      return fn(tx);
    },
    { timeout: 15_000 },
  );
}

export interface AdminActor {
  /** user id, "api-key" or other stable identifier */
  id: string;
  role?: string;
  /** tenant the action targets, if any (used for the audit row) */
  tenantId?: string | null;
}

/**
 * Audited super-admin path (admin_user, BYPASSRLS). Writes an audit_log row
 * (same transaction) for every call. `action` is e.g. "tenant.create".
 */
export async function withAdmin<T>(
  actor: AdminActor,
  action: string,
  fn: (tx: Tx) => Promise<T>,
  opts: { target?: string | null; meta?: Prisma.InputJsonValue } = {},
): Promise<T> {
  return adminClient().$transaction(
    async (tx) => {
      const result = await fn(tx);
      await tx.auditLog.create({
        data: {
          tenantId: actor.tenantId ?? null,
          actor: actor.id,
          actorRole: actor.role ?? "super_admin",
          action,
          target: opts.target ?? null,
          meta: opts.meta ?? {},
        },
      });
      return result;
    },
    { timeout: 20_000 },
  );
}

/**
 * Un-audited admin read for infrastructure paths that have no actor (host->tenant
 * lookup on cache miss, domain poll job lookups). Keep usages minimal.
 */
export async function adminRead<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return adminClient().$transaction(fn);
}
