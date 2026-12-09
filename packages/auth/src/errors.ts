export type AuthErrorCode = "invalid" | "not_found" | "conflict" | "forbidden" | "rate_limited" | "unauthorized";

const STATUS: Record<AuthErrorCode, number> = {
  invalid: 422, not_found: 404, conflict: 409, forbidden: 403, rate_limited: 429, unauthorized: 401,
};

export class AuthError extends Error {
  readonly status: number;
  constructor(readonly code: AuthErrorCode, message: string) {
    super(message);
    this.name = "AuthError";
    this.status = STATUS[code];
  }
}
