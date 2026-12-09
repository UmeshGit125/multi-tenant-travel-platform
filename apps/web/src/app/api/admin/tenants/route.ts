import { z } from "zod";
import { requireSuperAdmin } from "@/server/admin-auth";
import { handle, json, parseJson } from "@/server/http";
import { createTenant, listTenantsAdmin, slugSchema, originOfRequest } from "@/server/tenants";

export const dynamic = "force-dynamic";

const createBody = z.object({ name: z.string().trim().min(1).max(120), slug: slugSchema, adminEmail: z.string().email().max(254) });

export const POST = handle(async (req) => {
  const actor = await requireSuperAdmin(req, "tenant:create");
  const input = await parseJson(req, createBody);
  const out = await createTenant(actor, input, originOfRequest(req));
  return json(out, 201);
});

export const GET = handle(async (req) => {
  await requireSuperAdmin(req, "tenant:read");
  return json({ tenants: await listTenantsAdmin() });
});
