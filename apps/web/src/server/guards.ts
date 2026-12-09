import { can, type AuthUser } from "@wl/auth";
import type { Action } from "@wl/config";
import { getSession, type AppSession } from "./auth";
import { getTenantId } from "./tenant";
import { err } from "./http";

export interface TenantCaller {
  session: AppSession;
  tenantId: string;
  user: AuthUser;
}

/**
 * Guard for tenant-scoped routes: session must exist, be bound to this request's tenant, and
 * pass can(). The tenant id comes ONLY from the signed middleware header, never body/query.
 */
export async function requireTenantCaller(req: Request, action: Action, ownerId?: string): Promise<TenantCaller> {
  const tenantId = await getTenantId(req.headers);
  if (!tenantId) throw err.notFound("no tenant for this host");
  const session = await getSession();
  if (!session) throw err.unauthorized();
  const user: AuthUser = { id: session.userId, role: session.role, tenantId: session.tenantId };
  if (session.tenantId !== tenantId || !can(user, action, { tenantId, ownerId })) throw err.forbidden();
  return { session, tenantId, user };
}

export function clientIpOf(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}
