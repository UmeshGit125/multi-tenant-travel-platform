import bcrypt from "bcryptjs";
import Redis from "ioredis";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_CONFIG, validateTenantConfig, ROLES, type TenantConfig } from "@wl/config";
import { loadRootEnv } from "./env";

loadRootEnv();

export const DEMO_PASSWORD = "Passw0rd!demo";

interface DemoTenant {
  slug: string;
  name: string;
  host: string;
  isSubdomain: boolean;
  theme: Partial<TenantConfig["brand"]>;
  modules: TenantConfig["modules"];
  markups: TenantConfig["markupRules"];
}

const root = process.env.PLATFORM_ROOT_DOMAIN ?? "platform.localtest.me";

const DEMOS: DemoTenant[] = [
  {
    slug: "acme", name: "Acme Travel", host: `acme.${root}`, isSubdomain: true,
    theme: {
      colors: { primary: "#4f46e5", secondary: "#1e1b4b", accent: "#f59e0b", bg: "#ffffff", text: "#111827" },
      fonts: { body: "Inter", heading: "Poppins" }, radius: "12px",
    },
    modules: { flights: true, trains: true, planner: false },
    markups: [
      { module: "flights", type: "percentage", value: 5 },
      { module: "trains", type: "fixed", value: 3, currency: "USD" },
    ],
  },
  {
    slug: "globex", name: "Globex Journeys", host: "book.partner-b.localtest.me", isSubdomain: false,
    theme: {
      colors: { primary: "#059669", secondary: "#064e3b", accent: "#e11d48", bg: "#0f172a", text: "#f8fafc" },
      fonts: { body: "Georgia", heading: "Playfair Display" }, radius: "2px",
    },
    modules: { flights: true, trains: false, planner: true },
    markups: [
      { module: "flights", type: "percentage", value: 8.5 },
      { module: "planner", type: "fixed", value: 10, currency: "EUR" },
    ],
  },
];

/** Seeds demo tenants idempotently using the admin connection, and warms the KV host map. */
export async function seed(): Promise<void> {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) throw new Error("DATABASE_ADMIN_URL is not set");
  const db = new PrismaClient({ datasourceUrl: url });
  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  const records: Array<{ host: string; value: string }> = [];
  const tenantIds: string[] = [];

  try {
    for (const d of DEMOS) {
      const cfg = validateTenantConfig({
        ...DEFAULT_CONFIG(d.name),
        brand: { ...DEFAULT_CONFIG(d.name).brand, ...d.theme },
        modules: d.modules, markupRules: d.markups,
        seo: { title: d.name, description: `${d.name}: travel services are coming soon` },
      });
      const tenant = await db.tenant.upsert({
        where: { slug: d.slug }, update: { name: d.name, status: "active" },
        create: { slug: d.slug, name: d.name, status: "active" },
      });
      tenantIds.push(tenant.id);
      await db.tenantConfig.upsert({
        where: { tenantId: tenant.id }, update: { config: cfg, version: cfg.version },
        create: { tenantId: tenant.id, config: cfg, version: cfg.version },
      });
      await db.tenantDomain.upsert({
        where: { domain: d.host },
        update: { status: "active", tenantId: tenant.id },
        create: { tenantId: tenant.id, domain: d.host, isSubdomain: d.isSubdomain, status: "active", verifiedAt: new Date() },
      });
      records.push({ host: d.host, value: JSON.stringify({ tenantId: tenant.id, slug: d.slug, status: "active" }) });

      await db.markupRule.deleteMany({ where: { tenantId: tenant.id } });
      await db.markupRule.createMany({
        data: d.markups.map((m) => ({ tenantId: tenant.id, module: m.module, type: m.type, value: m.value, currency: m.currency ?? null })),
      });

      const userIds: Record<string, string> = {};
      for (const role of ROLES) {
        const email = `${role}@${d.slug}.test`;
        const user = await db.user.upsert({
          where: { tenantId_email: { tenantId: tenant.id, email } },
          update: { passwordHash: hash },
          create: { tenantId: tenant.id, email, name: `${d.name} ${role}`, passwordHash: hash },
        });
        userIds[role] = user.id;
        await db.membership.upsert({
          where: { tenantId_userId: { tenantId: tenant.id, userId: user.id } },
          update: { role }, create: { tenantId: tenant.id, userId: user.id, role },
        });
      }

      await db.booking.deleteMany({ where: { tenantId: tenant.id } });
      await db.booking.createMany({
        data: [
          { tenantId: tenant.id, userId: userIds.traveler!, module: "flights", status: "confirmed", totalAmount: 420.5, currency: "USD" },
          { tenantId: tenant.id, userId: userIds.traveler!, module: "trains", status: "draft", totalAmount: 55, currency: "USD" },
          { tenantId: tenant.id, userId: userIds.agent!, module: "flights", status: "confirmed", totalAmount: 980, currency: "USD" },
        ],
      });
    }
  } finally {
    await db.$disconnect();
  }

  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    const redis = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
    try {
      await redis.connect();
      for (const r of records) await redis.set(`host:${r.host}`, r.value);
      for (const id of tenantIds) await redis.del(`tenantcfg:${id}`);
    } catch (e) {
      console.warn("seed: could not warm KV host map:", (e as Error).message);
    } finally {
      redis.disconnect();
    }
  }
  console.log(`seeded: ${DEMOS.map((d) => `${d.slug} (${d.host})`).join(", ")}; password ${DEMO_PASSWORD}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed().catch((e) => { console.error(e); process.exit(1); });
}
