import { z } from "zod";
import { acceptInvite } from "@wl/auth";
import { getTenantId } from "@/server/tenant";
import { err, handle, json, parseJson } from "@/server/http";

export const dynamic = "force-dynamic";

const body = z.object({ token: z.string().min(10).max(200), password: z.string().min(1).max(200), name: z.string().min(1).max(120).optional() });

/** Accepts an invite on the tenant it was issued for; the same token on another tenant host is a 404. */
export const POST = handle(async (req) => {
  const tenantId = await getTenantId(req.headers);
  if (!tenantId) throw err.notFound("no tenant for this host");
  const input = await parseJson(req, body);
  const user = await acceptInvite(tenantId, input);
  return json({ user: { id: user.id, email: user.email, role: user.role } });
});
