import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Monorepo: load the root .env (Next only reads apps/web/.env by default).
const rootEnv = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(rootEnv) && typeof process.loadEnvFile === "function") {
  try { process.loadEnvFile(rootEnv); } catch { /* ignore */ }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@wl/ui", "@wl/config", "@wl/db", "@wl/auth"],
  serverExternalPackages: ["sharp", "ioredis", "@prisma/client"],
  poweredByHeader: false,
  images: { remotePatterns: [{ protocol: "http", hostname: "localhost" }, { protocol: "https", hostname: "**" }] },
};
export default nextConfig;
