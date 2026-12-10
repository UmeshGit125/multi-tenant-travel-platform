import { notFound } from "next/navigation";
import { ComingSoon } from "@/components/ComingSoon";
import { getTenantCtx } from "@/lib/tenant-data";

export const metadata = { title: "Trip planner" };

export default async function Page() {
  const ctx = await getTenantCtx();
  if (!ctx || !ctx.config.modules.planner) notFound();
  return <ComingSoon kind="planner" brand={ctx.config.brand.name} />;
}
