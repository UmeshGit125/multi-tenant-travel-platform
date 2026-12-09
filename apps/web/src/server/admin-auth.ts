import { timingSafeEqual } from "node:crypto";
import { can } from "@wl/auth";
import type { Action } from "@wl/config";
import type { AdminActor } from "@wl/db";
import { env } from "./env";
import { getSession } from "./auth";
import { err } from "./http";

function keyMatches(given: string): boolean {
  const expected = env.adminApiKey;
  if (!expected || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/**
 * Super Admin guard: `Authorization: Bearer $ADMIN_API_KEY` or a super_admin session.
 * Always checked through can(). 401 when unauthenticated, 403 when authenticated but not allowed.
 */
export async function requireSuperAdmin(req: Request, action: Action): Promise<AdminActor> {
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    if (!keyMatches(auth.slice(7).trim())) throw err.unauthorized("invalid admin API key");
    return { id: "api-key", role: "super_admin" };
  }
  const s = await getSession();
  if (!s) throw err.unauthorized();
  // Platform-level endpoints: only the super_admin role, never a tenant-scoped role that happens to hold a similar action.
  if (s.role !== "super_admin" || !can({ id: s.userId, role: s.role, tenantId: s.tenantId }, action)) throw err.forbidden();
  return { id: s.userId, role: s.role };
}
