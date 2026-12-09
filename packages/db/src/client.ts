import { PrismaClient } from "@prisma/client";

const g = globalThis as unknown as { __wlApp?: PrismaClient; __wlAdmin?: PrismaClient };

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

/** Client connected as app_user (no BYPASSRLS). Internal: use withTenant(). */
export function appClient(): PrismaClient {
  return (g.__wlApp ??= new PrismaClient({ datasourceUrl: required("DATABASE_URL") }));
}

/** Client connected as admin_user (BYPASSRLS). Internal: use withAdmin(). */
export function adminClient(): PrismaClient {
  return (g.__wlAdmin ??= new PrismaClient({ datasourceUrl: required("DATABASE_ADMIN_URL") }));
}

export async function disconnectAll(): Promise<void> {
  await Promise.all([g.__wlApp?.$disconnect(), g.__wlAdmin?.$disconnect()]);
  g.__wlApp = undefined;
  g.__wlAdmin = undefined;
}
