import { notFound, redirect } from "next/navigation";
import type { TenantConfig } from "@wl/config";
import { Container, Alert } from "@wl/ui";
import { AgencyDashboard } from "@/components/AgencyDashboard";
import { getSessionInfo, getTenantCtx, serverApi } from "@/lib/tenant-data";

export const metadata = { title: "Agency dashboard", robots: { index: false } };

export default async function Agency() {
  const ctx = await getTenantCtx();
  if (!ctx) notFound();
  const s = await getSessionInfo();
  if (!s) redirect("/login");
  // Server-side role gate. The API enforces the same rules independently.
  if (s.role !== "agency_admin" && s.role !== "agent") {
    return <Container style={{ paddingBlock: "3rem" }}><h1>Not allowed</h1><Alert tone="error" data-testid="forbidden">Your account doesn't have access to the agency dashboard.</Alert></Container>;
  }
  let config = ctx.config;
  if (s.role === "agency_admin") {
    const r = await serverApi<{ config?: TenantConfig } & Partial<TenantConfig>>("/api/tenant/config");
    if (r.ok && r.data) config = (r.data.config ?? (r.data as TenantConfig));
  }
  return (
    <Container style={{ paddingBlock: "2rem" }}>
      <h1>{s.role === "agent" ? "Bookings" : "Agency dashboard"}</h1>
      <AgencyDashboard initial={config} role={s.role} />
    </Container>
  );
}
