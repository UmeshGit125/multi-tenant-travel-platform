import { api, ApiError } from "./api";

async function csrf(): Promise<string> {
  const r = await api<{ csrfToken: string }>("/api/auth/csrf");
  return r.csrfToken;
}

async function authPost(path: string, fields: Record<string, string>) {
  const csrfToken = await csrf();
  const res = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/x-www-form-urlencoded", "x-auth-return-redirect": "1" },
    body: new URLSearchParams({ csrfToken, json: "true", ...fields }),
  });
  let data: { url?: string; error?: { message?: string; code?: string } } = {};
  try { data = await res.json(); } catch { /* empty */ }
  return { res, data };
}

export async function passwordLogin(email: string, password: string): Promise<void> {
  const { res, data } = await authPost("/api/auth/callback/credentials", { email, password, callbackUrl: "/account" });
  if (res.status === 429) throw new ApiError(429, "rate_limited", data.error?.message ?? "Too many attempts. Wait a minute and try again.");
  if (data.url && /[?&]error=/.test(data.url)) throw new ApiError(401, "invalid_credentials", "Email or password is incorrect.");
  if (!res.ok) throw new ApiError(res.status, data.error?.code ?? "error", data.error?.message ?? "Sign in failed. Try again.");
}

export async function magicLink(email: string): Promise<void> {
  const { res, data } = await authPost("/api/auth/signin/email", { email, callbackUrl: "/account" });
  if (res.status === 429) throw new ApiError(429, "rate_limited", data.error?.message ?? "Too many requests. Try again shortly.");
  if (!res.ok || (data.url && /[?&]error=/.test(data.url))) throw new ApiError(res.status || 400, "magic_link_failed", data.error?.message ?? "We couldn't send a sign-in link. Check the address and try again.");
}

export async function signOut(): Promise<void> {
  await authPost("/api/auth/signout", {});
}
