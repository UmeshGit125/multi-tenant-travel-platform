import { requireTenantCaller } from "@/server/guards";
import { err, handle, json, parseJson } from "@/server/http";
import { getTenantConfig } from "@/server/tenant";
import { configPatchSchema, updateOwnConfig } from "@/server/tenants";

export const dynamic = "force-dynamic";

export const GET = handle(async (req) => {
  const { tenantId } = await requireTenantCaller(req, "tenant:config:edit");
  return json({ config: await getTenantConfig(tenantId) });
});

export const PATCH = handle(async (req) => {
  const patch = await parseJson(req, configPatchSchema);
  const { tenantId, session } = await requireTenantCaller(req, "tenant:config:edit");
  if ("markupRules" in patch) await requireTenantCaller(req, "markup:edit");
  if (Object.keys(patch).length === 0) throw err.invalid("empty patch");
  const config = await updateOwnConfig(tenantId, { id: session.userId, role: session.role }, patch);
  return json({ config });
});
