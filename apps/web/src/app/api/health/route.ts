import { getTenantId } from "@/server/tenant";
import { handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

export const GET = handle(async (req) => {
  const tenantId = await getTenantId(req.headers);
  return json(tenantId ? { ok: true, tenantId } : { ok: true });
});
