import { NextResponse } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { AuthError } from "@wl/auth";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly headers?: Record<string, string>) {
    super(message);
  }
}

export const err = {
  unauthorized: (m = "authentication required") => new ApiError(401, "unauthorized", m),
  forbidden: (m = "you do not have permission to do this") => new ApiError(403, "forbidden", m),
  notFound: (m = "not found") => new ApiError(404, "not_found", m),
  invalid: (m: string) => new ApiError(422, "invalid_request", m),
  conflict: (m: string) => new ApiError(409, "conflict", m),
  tooMany: (m: string, retryAfter?: number) =>
    new ApiError(429, "rate_limited", m, retryAfter ? { "retry-after": String(retryAfter) } : undefined),
};

export function json<T>(body: T, status = 200, headers?: Record<string, string>): NextResponse {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
}

export function errorResponse(e: ApiError): NextResponse {
  return json({ error: { code: e.code, message: e.message } }, e.status, e.headers);
}

const INFRA_RE = /Command timed out|ECONNREFUSED|ECONNRESET|ETIMEDOUT|Connection is closed|Stream isn't writeable|Reached the max retries|Can't reach database|Connection terminated|MaxRetriesPerRequest/i;
export function isInfraError(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const code = (e as { code?: string }).code;
  return INFRA_RE.test(e.message) || code === "P1001" || code === "P1002" || code === "P2024" || e.name === "MaxRetriesPerRequestError";
}

type Handler<C> = (req: Request, ctx: C) => Promise<NextResponse>;

/** Wraps a route handler: maps thrown errors to the JSON error contract. */
export function handle<C = unknown>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof ApiError) return errorResponse(e);
      if (e instanceof AuthError) return errorResponse(new ApiError(e.status, e.code === "invalid" ? "invalid_request" : e.code, e.message));
      if (e instanceof ZodError) {
        return errorResponse(err.invalid(e.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ")));
      }
      if (isInfraError(e)) {
        console.error("[api] dependency unavailable:", e instanceof Error ? e.message : e);
        return errorResponse(new ApiError(503, "service_unavailable", "a required service is temporarily unavailable; retry shortly", { "retry-after": "5" }));
      }
      console.error("[api] unhandled", e);
      return errorResponse(new ApiError(500, "internal_error", "internal server error"));
    }
  };
}

export async function parseJson<S extends ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try { raw = await req.json(); } catch { throw err.invalid("request body must be valid JSON"); }
  return schema.parse(raw);
}

/** Route params in Next 15 are async. */
export type Params<T extends Record<string, string>> = { params: Promise<T> };
