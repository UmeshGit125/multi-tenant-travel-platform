import { withTenant } from "@wl/db";
import { requireTenantCaller } from "@/server/guards";
import { handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Team list for the Agency dashboard (agency_admin). `agents` is an alias of `members` for older UI code. */
export const GET = handle(async (req) => {
  const { tenantId } = await requireTenantCaller(req, "agent:invite");
  const rows = await withTenant(tenantId, (tx) =>
    tx.membership.findMany({ where: { tenantId }, include: { user: { select: { id: true, email: true, name: true } } }, orderBy: { createdAt: "asc" } }));
  const members = rows.map((m) => ({ id: m.user.id, email: m.user.email, name: m.user.name, role: m.role, createdAt: m.createdAt }));
  return json({ members, agents: members.filter((m) => m.role === "agent") });
});
