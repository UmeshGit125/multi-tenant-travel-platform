import { z } from "zod";
import { changeMemberRole } from "@wl/auth";
import { withTenant } from "@wl/db";
import { requireTenantCaller } from "@/server/guards";
import { err, handle, json, parseJson, type Params } from "@/server/http";
import { auditTenant } from "@/server/audit";

export const dynamic = "force-dynamic";
type Ctx = Params<{ userId: string }>;

const uid = (raw: string): string => {
  if (!z.string().uuid().safeParse(raw).success) throw err.notFound("member not found");
  return raw;
};

/** Role change inside the caller's tenant (audited). Agency Admins may set agent|traveler|agency_admin. */
export const PATCH = handle<Ctx>(async (req, { params }) => {
  const userId = uid((await params).userId);
  const { role } = await parseJson(req, z.object({ role: z.enum(["agency_admin", "agent", "traveler"]) }));
  const { tenantId, session } = await requireTenantCaller(req, "agent:invite");
  if (userId === session.userId) throw err.forbidden("you cannot change your own role");
  await changeMemberRole({ id: session.userId, role: session.role }, tenantId, userId, role);
  return json({ ok: true, userId, role });
});

/** Removes a member (agents/travelers only). */
export const DELETE = handle<Ctx>(async (req, { params }) => {
  const userId = uid((await params).userId);
  const { tenantId, session } = await requireTenantCaller(req, "agent:remove");
  if (userId === session.userId) throw err.forbidden("you cannot remove yourself");
  const removed = await withTenant(tenantId, async (tx) => {
    const m = await tx.membership.findFirst({ where: { tenantId, userId } });
    if (!m) throw err.notFound("member not found");
    if (m.role === "agency_admin" || m.role === "super_admin") throw err.forbidden("cannot remove an admin");
    await tx.membership.delete({ where: { id: m.id } });
    return m.role;
  });
  await auditTenant(tenantId, { id: session.userId, role: session.role }, "member.remove", userId, { role: removed });
  return json({ ok: true });
});
