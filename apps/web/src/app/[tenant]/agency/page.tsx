import { notFound, redirect } from "next/navigation";
import type { TenantConfig } from "@wl/config";
import { Container, PageHeader, Alert } from "@wl/ui";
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
    return <Container className="wl-page"><h1>Not allowed</h1><Alert tone="error" data-testid="forbidden">Your account doesn't have access to the agency dashboard.</Alert></Container>;
  }
  let config = ctx.config;
  if (s.role === "agency_admin") {
    const r = await serverApi<{ config?: TenantConfig } & Partial<TenantConfig>>("/api/tenant/config");
    if (r.ok && r.data) config = (r.data.config ?? (r.data as TenantConfig));
  }
  return (
    <>
      <PageHeader title={s.role === "agent" ? "Bookings" : "Agency dashboard"} description={s.role === "agent" ? "Bookings made on this site." : "Manage your brand, markup, modules, team and bookings."} />
      <Container className="wl-page"><AgencyDashboard initial={config} role={s.role} /></Container>
    </>
  );
}
