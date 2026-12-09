import { notFound } from "next/navigation";
import { Container } from "@wl/ui";
import { Markdown } from "@/components/Markdown";
import { getTenantCtx } from "@/lib/tenant-data";

export const metadata = { title: "Terms of service" };

const DEFAULT_MD = `## Terms of service

These are the platform default terms. By using this site you agree to use it lawfully and to pay for the services you book. The operator of this site can update these terms at any time.
`;

export default async function Page() {
  const ctx = await getTenantCtx();
  if (!ctx) notFound();
  const md = ctx.config.legal.termsMd ?? DEFAULT_MD;
  return <Container style={{ paddingBlock: "3rem" }} data-testid="legal-terms"><h1>Terms of service</h1><Markdown source={md} /></Container>;
}
