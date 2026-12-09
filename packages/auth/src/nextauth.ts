import Credentials from "next-auth/providers/credentials";
import type { NextAuthConfig } from "next-auth";
import type { Role } from "@wl/config";
import { authenticatePassword, findSessionUser, type SessionUser } from "./service";
import {
  checkLimit, recordFailure, clearLimit, loginKey, loginIpKey, LOGIN_LIMIT, LOGIN_IP_LIMIT, type RateLimitStore,
} from "./rate-limit";
import { consumeMagicToken, type TokenStore } from "./tokens";

export const SESSION_COOKIE = "wl_session";

export interface ResolvedTenant {
  tenantId: string;
  host: string;
}

export interface AuthDeps {
  secret: string;
  secureCookies: boolean;
  /** Verified tenant for this request (from signed middleware headers), or null. */
  resolveTenant(req: Request): Promise<ResolvedTenant | null>;
  redis: RateLimitStore & TokenStore;
}

declare module "next-auth" {
  interface Session {
    user: { id: string; email: string; name?: string | null; role: Role; tenantId: string; host: string };
  }
}

type WlToken = { uid?: string; role?: Role; tenantId?: string; host?: string };

export const clientIp = (req: Request): string =>
  req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";

/**
 * Auth.js config. Sessions are JWTs in a host-only cookie `wl_session` (no Domain attribute),
 * bound to {tenantId, host}. Providers: "credentials" (email+password) and "magic-link"
 * (single-use token issued by POST /api/auth/magic-link and emailed).
 */
export function createAuthConfig(deps: AuthDeps): NextAuthConfig {
  const toUser = (u: SessionUser, host: string) => ({ id: u.id, email: u.email, name: u.name, role: u.role, tenantId: u.tenantId, host });

  return {
    secret: deps.secret,
    trustHost: true,
    session: { strategy: "jwt", maxAge: 7 * 24 * 3600 },
    cookies: {
      sessionToken: {
        name: SESSION_COOKIE,
        options: { httpOnly: true, sameSite: "lax", path: "/", secure: deps.secureCookies }, // no `domain`: host-scoped
      },
    },
    pages: { signIn: "/login" },
    providers: [
      Credentials({
        id: "credentials",
        credentials: { email: {}, password: {} },
        async authorize(creds, request) {
          const t = await deps.resolveTenant(request);
          const email = typeof creds?.email === "string" ? creds.email : "";
          const password = typeof creds?.password === "string" ? creds.password : "";
          if (!t || !email || !password) return null;
          const ek = loginKey(t.tenantId, email);
          const ik = loginIpKey(t.tenantId, clientIp(request));
          const [e, i] = await Promise.all([checkLimit(deps.redis, ek, LOGIN_LIMIT), checkLimit(deps.redis, ik, LOGIN_IP_LIMIT)]);
          if (!e.allowed || !i.allowed) return null;
          const user = await authenticatePassword(t.tenantId, email, password);
          if (!user) {
            await Promise.all([recordFailure(deps.redis, ek, LOGIN_LIMIT), recordFailure(deps.redis, ik, LOGIN_IP_LIMIT)]);
            return null;
          }
          await clearLimit(deps.redis, ek);
          return toUser(user, t.host);
        },
      }),
      Credentials({
        id: "magic-link",
        credentials: { token: {} },
        async authorize(creds, request) {
          const t = await deps.resolveTenant(request);
          const token = typeof creds?.token === "string" ? creds.token : "";
          if (!t || !token) return null;
          const claim = await consumeMagicToken(deps.redis, token);
          if (!claim || claim.tenantId !== t.tenantId) return null; // token minted for another tenant is useless here
          const user = await findSessionUser(t.tenantId, claim.email);
          return user ? toUser(user, t.host) : null;
        },
      }),
    ],
    callbacks: {
      async jwt({ token, user }) {
        const t = token as typeof token & WlToken;
        if (user) {
          const u = user as typeof user & { role: Role; tenantId: string; host: string };
          t.uid = u.id; t.role = u.role; t.tenantId = u.tenantId; t.host = u.host;
        }
        return t;
      },
      async session({ session, token }) {
        const t = token as typeof token & WlToken;
        session.user = {
          ...session.user,
          id: t.uid ?? "", email: session.user?.email ?? "", role: (t.role ?? "traveler") as Role,
          tenantId: t.tenantId ?? "", host: t.host ?? "",
        };
        return session;
      },
    },
  };
}
