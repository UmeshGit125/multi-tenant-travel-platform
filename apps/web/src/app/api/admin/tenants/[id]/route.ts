import { z } from "zod";
import { requireSuperAdmin } from "@/server/admin-auth";
import { err, handle, json, parseJson, type Params } from "@/server/http";
import { adminPatchSchema, getTenantAdmin, patchTenantAdmin } from "@/server/tenants";

export const dynamic = "force-dynamic";
type Ctx = Params<{ id: string }>;
const idSchema = z.string().uuid();

function tenantId(raw: string): string {
  const p = idSchema.safeParse(raw);
  if (!p.success) throw err.notFound("tenant not found");
  return p.data;
}

export const GET = handle<Ctx>(async (req, { params }) => {
  await requireSuperAdmin(req, "tenant:read");
  const t = await getTenantAdmin(tenantId((await params).id));
  if (!t) throw err.notFound("tenant not found");
  return json({ tenant: t });
});

export const PATCH = handle<Ctx>(async (req, { params }) => {
  const actor = await requireSuperAdmin(req, "tenant:config:edit"); // authenticate before anything else
  const id = tenantId((await params).id);
  const body = await parseJson(req, adminPatchSchema);
  if (body.status) await requireSuperAdmin(req, "tenant:suspend");
  const out = await patchTenantAdmin(actor, id, body);
  return json({ tenant: out.tenant, config: out.config });
});
