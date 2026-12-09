import { notFound } from "next/navigation";
import { Container } from "@wl/ui";
import { Markdown } from "@/components/Markdown";
import { getTenantCtx } from "@/lib/tenant-data";

export const metadata = { title: "Privacy policy" };

const DEFAULT_MD = `## Privacy policy

This is the platform default policy. We collect only the details needed to run your account and bookings, and we never share them with other brands on this platform.
`;

export default async function Page() {
  const ctx = await getTenantCtx();
  if (!ctx) notFound();
  const md = ctx.config.legal.privacyMd ?? DEFAULT_MD;
  return <Container style={{ paddingBlock: "3rem" }} data-testid="legal-privacy"><h1>Privacy policy</h1><Markdown source={md} /></Container>;
}
