import { notFound } from "next/navigation";
import { Container, Alert } from "@wl/ui";
import { getTenantCtx } from "@/lib/tenant-data";

export const metadata = { title: "Trip planner" };

export default async function Page() {
  const ctx = await getTenantCtx();
  if (!ctx || !ctx.config.modules.planner) notFound();
  return (
    <Container className="wl-stack" style={{ paddingBlock: "3rem" }} data-testid="module-planner">
      <h1>Trip planner</h1>
      <Alert tone="info">The trip planner is coming soon on {ctx.config.brand.name}.</Alert>
    </Container>
  );
}
