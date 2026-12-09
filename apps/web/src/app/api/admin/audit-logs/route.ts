import { z } from "zod";
import { adminRead } from "@wl/db";
import { requireSuperAdmin } from "@/server/admin-auth";
import { handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

const query = z.object({
  tenantId: z.string().uuid().optional(),
  action: z.string().max(100).optional(),
  actor: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  before: z.string().datetime().optional(),
});

export const GET = handle(async (req) => {
  await requireSuperAdmin(req, "audit:read");
  const q = query.parse(Object.fromEntries(new URL(req.url).searchParams));
  const logs = await adminRead((tx) =>
    tx.auditLog.findMany({
      where: {
        ...(q.tenantId ? { tenantId: q.tenantId } : {}),
        ...(q.action ? { action: q.action } : {}),
        ...(q.actor ? { actor: q.actor } : {}),
        ...(q.before ? { createdAt: { lt: new Date(q.before) } } : {}),
      },
      orderBy: { createdAt: "desc" }, take: q.limit,
    }));
  return json({ logs });
});
