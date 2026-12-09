import { z } from "zod";
import { issueInvite } from "@wl/auth";
import { withTenant } from "@wl/db";
import { requireTenantCaller } from "@/server/guards";
import { handle, json, parseJson } from "@/server/http";
import { getTenantConfig } from "@/server/tenant";
import { brandFor, inviteEmail, sendMail } from "@/server/email";
import { originOfRequest } from "@/server/tenants";
import { requestHost } from "@/server/edge/sign";

export const dynamic = "force-dynamic";

// Agency Admins invite Agents to their own tenant (AU-3). Other roles are not invitable here.
const body = z.object({ email: z.string().email().max(254), role: z.literal("agent").default("agent") });

export const POST = handle(async (req) => {
  const input = await parseJson(req, body);
  const { tenantId, session } = await requireTenantCaller(req, "agent:invite");
  const inv = await withTenant(tenantId, async (tx) => {
    const issued = await issueInvite(tx, { tenantId, email: input.email, role: input.role, invitedBy: session.userId });
    await tx.auditLog.create({
      data: { tenantId, actor: session.userId, actorRole: session.role, action: "invite.create", target: input.email.toLowerCase(), meta: { role: input.role } },
    });
    return issued;
  });
  const host = requestHost(req.headers);
  const cfg = await getTenantConfig(tenantId);
  const url = `${originOfRequest(req)}/accept-invite?token=${inv.token}`;
  await sendMail(inviteEmail(brandFor(cfg, host), input.email, url, input.role, tenantId));
  return json({ invite: { id: inv.inviteId, email: input.email.toLowerCase(), role: input.role, expiresAt: inv.expiresAt }, inviteToken: inv.token }, 201);
});

export const GET = handle(async (req) => {
  const { tenantId } = await requireTenantCaller(req, "agent:invite");
  const invites = await withTenant(tenantId, (tx) =>
    tx.invite.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, email: true, role: true, expiresAt: true, acceptedAt: true, createdAt: true } }));
  return json({ invites });
});
