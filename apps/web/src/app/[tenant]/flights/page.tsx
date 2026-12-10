import { notFound } from "next/navigation";
import { ComingSoon } from "@/components/ComingSoon";
import { getTenantCtx } from "@/lib/tenant-data";

export const metadata = { title: "Flights" };

export default async function Page() {
  const ctx = await getTenantCtx();
  if (!ctx || !ctx.config.modules.flights) notFound();
  return <ComingSoon kind="flights" brand={ctx.config.brand.name} />;
}
