import { can } from "@wl/auth";
import { withTenant } from "@wl/db";
import { requireTenantCaller } from "@/server/guards";
import { handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** agent / agency_admin: all bookings of the tenant; traveler: only their own. Always inside withTenant (RLS). */
export const GET = handle(async (req) => {
  const { tenantId, user } = await requireTenantCaller(req, "booking:read:own");
  const all = can(user, "booking:read:tenant", { tenantId });
  const rows = await withTenant(tenantId, (tx) =>
    tx.booking.findMany({ where: { tenantId, ...(all ? {} : { userId: user.id }) }, orderBy: { createdAt: "desc" }, take: 200 }));
  return json({
    bookings: rows.map((b) => ({
      id: b.id, reference: `BK-${b.id.slice(0, 8).toUpperCase()}`, module: b.module, status: b.status,
      amount: Number(b.totalAmount), currency: b.currency, markupRuleId: b.markupRuleId, userId: b.userId, createdAt: b.createdAt,
    })),
  });
});
