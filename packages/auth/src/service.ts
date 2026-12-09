import { withTenant, type Tx } from "@wl/db";
import type { Role } from "@wl/config";
import { AuthError } from "./errors";
import { hashPassword, verifyPassword, MIN_PASSWORD_LENGTH } from "./password";
import { randomToken, sha256 } from "./tokens";

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  tenantId: string;
}

const normEmail = (e: string): string => e.trim().toLowerCase();

async function loadUser(tx: Tx, tenantId: string, email: string) {
  const user = await tx.user.findFirst({
    where: { tenantId, email: normEmail(email), deletedAt: null },
    include: { memberships: { where: { tenantId } } },
  });
  const m = user?.memberships[0];
  return user && m ? { user, role: m.role as Role } : null;
}

/** Verifies email+password inside the tenant; null on any failure (no enumeration). */
export async function authenticatePassword(tenantId: string, email: string, password: string): Promise<SessionUser | null> {
  const found = await withTenant(tenantId, (tx) => loadUser(tx, tenantId, email));
  const ok = await verifyPassword(password, found?.user.passwordHash);
  if (!found || !ok) return null;
  return { id: found.user.id, email: found.user.email, name: found.user.name, role: found.role, tenantId };
}

/** For magic-link sign-in after the token has been consumed and matched to this tenant. */
export async function findSessionUser(tenantId: string, email: string): Promise<SessionUser | null> {
  const found = await withTenant(tenantId, (tx) => loadUser(tx, tenantId, email));
  return found ? { id: found.user.id, email: found.user.email, name: found.user.name, role: found.role, tenantId } : null;
}

export function assertPasswordPolicy(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) throw new AuthError("invalid", `password must be at least ${MIN_PASSWORD_LENGTH} characters`);
}

export async function registerTraveler(tenantId: string, input: { email: string; password: string; name?: string }): Promise<SessionUser> {
  assertPasswordPolicy(input.password);
  const email = normEmail(input.email);
  const passwordHash = await hashPassword(input.password);
  return withTenant(tenantId, async (tx) => {
    if (await tx.user.findFirst({ where: { tenantId, email } })) throw new AuthError("conflict", "an account with this email already exists");
    const user = await tx.user.create({ data: { tenantId, email, name: input.name ?? null, passwordHash } });
    await tx.membership.create({ data: { tenantId, userId: user.id, role: "traveler" } });
    return { id: user.id, email, name: user.name, role: "traveler" as Role, tenantId };
  });
}

const INVITE_TTL_MS = 7 * 24 * 3600 * 1000;

/** Creates an invite row on any tx (tenant or admin). Returns the plaintext token (shown once / emailed). */
export async function issueInvite(
  tx: Tx,
  data: { tenantId: string; email: string; role: Role; invitedBy?: string | null },
): Promise<{ token: string; inviteId: string; expiresAt: Date }> {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const row = await tx.invite.create({
    data: { tenantId: data.tenantId, email: normEmail(data.email), role: data.role, tokenHash: sha256(token), invitedBy: data.invitedBy ?? null, expiresAt },
  });
  return { token, inviteId: row.id, expiresAt };
}

/** Consumes an invite inside the request's tenant. Same token on another tenant host -> not_found. */
export async function acceptInvite(
  tenantId: string,
  input: { token: string; password: string; name?: string },
): Promise<SessionUser> {
  assertPasswordPolicy(input.password);
  const passwordHash = await hashPassword(input.password);
  return withTenant(tenantId, async (tx) => {
    const inv = await tx.invite.findFirst({ where: { tenantId, tokenHash: sha256(input.token) } });
    if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw new AuthError("not_found", "invite is invalid or expired");
    const existing = await tx.user.findFirst({ where: { tenantId, email: inv.email } });
    const user = existing
      ? await tx.user.update({ where: { id: existing.id }, data: { passwordHash, name: existing.name ?? input.name ?? null, deletedAt: null } })
      : await tx.user.create({ data: { tenantId, email: inv.email, name: input.name ?? null, passwordHash } });
    const prior = await tx.membership.findFirst({ where: { tenantId, userId: user.id } });
    if (prior) await tx.membership.update({ where: { id: prior.id }, data: { role: inv.role } });
    else await tx.membership.create({ data: { tenantId, userId: user.id, role: inv.role } });
    await tx.invite.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
    await tx.auditLog.create({
      data: { tenantId, actor: user.id, actorRole: inv.role, action: "role.assign", target: user.id, meta: { via: "invite", inviteId: inv.id, from: prior?.role ?? null, to: inv.role } },
    });
    return { id: user.id, email: user.email, name: user.name, role: inv.role as Role, tenantId };
  });
}

/** Changes a membership role inside a tenant and writes the audit entry in the same transaction (AU-5). */
export async function changeMemberRole(
  actor: { id: string; role: Role },
  tenantId: string,
  userId: string,
  newRole: Role,
): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const m = await tx.membership.findFirst({ where: { tenantId, userId } });
    if (!m) throw new AuthError("not_found", "membership not found");
    await tx.membership.update({ where: { id: m.id }, data: { role: newRole } });
    await tx.auditLog.create({
      data: { tenantId, actor: actor.id, actorRole: actor.role, action: "role.change", target: userId, meta: { from: m.role, to: newRole } },
    });
  });
}
