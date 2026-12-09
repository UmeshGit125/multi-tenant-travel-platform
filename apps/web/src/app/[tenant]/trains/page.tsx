import { notFound } from "next/navigation";
import { Container, Alert } from "@wl/ui";
import { getTenantCtx } from "@/lib/tenant-data";

export const metadata = { title: "Trains" };

export default async function Page() {
  const ctx = await getTenantCtx();
  if (!ctx || !ctx.config.modules.trains) notFound();
  return (
    <Container className="wl-stack" style={{ paddingBlock: "3rem" }} data-testid="module-trains">
      <h1>Trains</h1>
      <Alert tone="info">Train booking is coming soon on {ctx.config.brand.name}.</Alert>
    </Container>
  );
}
