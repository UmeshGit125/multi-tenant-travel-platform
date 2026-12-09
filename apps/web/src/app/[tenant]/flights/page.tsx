import { notFound } from "next/navigation";
import { Container, Alert } from "@wl/ui";
import { getTenantCtx } from "@/lib/tenant-data";

export const metadata = { title: "Flights" };

export default async function Page() {
  const ctx = await getTenantCtx();
  if (!ctx || !ctx.config.modules.flights) notFound();
  return (
    <Container className="wl-stack" style={{ paddingBlock: "3rem" }} data-testid="module-flights">
      <h1>Flights</h1>
      <Alert tone="info">Flight booking is coming soon on {ctx.config.brand.name}.</Alert>
    </Container>
  );
}
