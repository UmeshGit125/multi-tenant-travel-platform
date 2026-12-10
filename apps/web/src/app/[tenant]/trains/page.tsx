import { notFound } from "next/navigation";
import { ComingSoon } from "@/components/ComingSoon";
import { getTenantCtx } from "@/lib/tenant-data";

export const metadata = { title: "Trains" };

export default async function Page() {
  const ctx = await getTenantCtx();
  if (!ctx || !ctx.config.modules.trains) notFound();
  return <ComingSoon kind="trains" brand={ctx.config.brand.name} />;
}
