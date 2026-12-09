import { NextResponse } from "next/server";
import { AuthError } from "next-auth";
import { signIn } from "@/server/auth";

export const dynamic = "force-dynamic";

/** Emailed link target: consumes the single-use token, sets the host-only wl_session cookie, redirects. */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  try {
    await signIn("magic-link", { token, redirectTo: "/account" });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.redirect(new URL("/login?error=magic-link", req.url));
    throw e; // NEXT_REDIRECT on success
  }
  return NextResponse.redirect(new URL("/account", req.url));
}
