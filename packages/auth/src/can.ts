import { ACTIONS, type Action, type Role } from "@wl/config";

export interface AuthUser {
  id: string;
  role: Role;
  tenantId: string;
}

export interface Resource {
  /** Tenant that owns the resource. If given, non-super-admins must match it. */
  tenantId?: string;
  /** Owner (user id) for "own" actions; if given it must equal user.id. */
  ownerId?: string;
}

const TENANT_ADMIN: readonly Action[] = [
  "tenant:read", "tenant:config:edit", "markup:edit", "agent:invite", "agent:remove",
  "asset:upload", "booking:create", "booking:read:tenant", "booking:read:own", "profile:read:own",
];
const GRANTS: Record<Role, readonly Action[] | "all"> = {
  super_admin: "all",
  agency_admin: TENANT_ADMIN,
  agent: ["booking:create", "booking:read:tenant", "booking:read:own", "profile:read:own"],
  traveler: ["booking:create", "booking:read:own", "profile:read:own"],
};

/**
 * Single authorization decision point. Pure; deny by default.
 * - super_admin may act on any tenant.
 * - Every other role is confined to its own tenant (resource.tenantId must match).
 * - "*:own" actions require resource.ownerId === user.id when ownerId is supplied.
 */
export function can(user: AuthUser | null | undefined, action: Action, resource: Resource = {}): boolean {
  if (!user || !user.id || !user.tenantId) return false;
  if (!(ACTIONS as readonly string[]).includes(action)) return false; // unknown action: deny, even for super_admin
  const grants = GRANTS[user.role];
  if (!grants) return false;
  if (grants !== "all" && !grants.includes(action)) return false;
  if (user.role === "super_admin") return true;
  if (resource.tenantId !== undefined && resource.tenantId !== user.tenantId) return false;
  if (action.endsWith(":own") && resource.ownerId !== undefined && resource.ownerId !== user.id) return false;
  return true;
}
