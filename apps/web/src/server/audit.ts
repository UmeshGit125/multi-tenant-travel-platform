import { withTenant, type Prisma } from "@wl/db";

/**
 * Audit entry for tenant-scoped actions performed through the app role (e.g. config edit by an
 * Agency Admin, invites). Super Admin actions are audited automatically by withAdmin().
 */
export async function auditTenant(
  tenantId: string,
  actor: { id: string; role: string },
  action: string,
  target?: string | null,
  meta: Prisma.InputJsonValue = {},
): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx.auditLog.create({ data: { tenantId, actor: actor.id, actorRole: actor.role, action, target: target ?? null, meta } }),
  );
}
