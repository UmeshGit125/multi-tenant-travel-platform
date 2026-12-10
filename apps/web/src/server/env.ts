/** Lazy, validated env access. Never import in client code. */
function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var ${name}`);
  return v;
}
const opt = (name: string, d: string): string => process.env[name] || d;

export const env = {
  get redisUrl() { return req("REDIS_URL"); },
  get platformRootDomain() { return opt("PLATFORM_ROOT_DOMAIN", "platform.localtest.me").toLowerCase(); },
  get tenantHeaderSecret() { return req("TENANT_HEADER_SECRET"); },
  get authSecret() { return req("AUTH_SECRET"); },
  get adminApiKey() { return process.env.ADMIN_API_KEY ?? ""; },
  /** Real Vercel in production unless explicitly set; mock only as the local/dev/test default. */
  get vercelMode() { return opt("VERCEL_MODE", process.env.NODE_ENV === "production" ? "real" : "mock"); },
  get vercelToken() { return process.env.VERCEL_TOKEN ?? ""; },
  get vercelProjectId() { return process.env.VERCEL_PROJECT_ID ?? ""; },
  get vercelTeamId() { return process.env.VERCEL_TEAM_ID ?? ""; },
  get s3Endpoint() { return opt("S3_ENDPOINT", "http://localhost:9100"); },
  get s3Bucket() { return opt("S3_BUCKET", "wl-assets"); },
  get s3AccessKey() { return req("S3_ACCESS_KEY"); },
  get s3SecretKey() { return req("S3_SECRET_KEY"); },
  get cdnBaseUrl() { return opt("CDN_BASE_URL", "http://localhost:9100/wl-assets").replace(/\/$/, ""); },
  get mockVerifyAfterPolls() { return Number(opt("MOCK_VERCEL_VERIFY_AFTER_POLLS", "3")); },
  get isProd() { return process.env.NODE_ENV === "production"; },
};
