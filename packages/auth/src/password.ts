import bcrypt from "bcryptjs";

const COST = 12;
export const MIN_PASSWORD_LENGTH = 10;

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

/** Constant-ish time: always runs a compare, even for unknown users, to avoid user enumeration. */
const DUMMY = bcrypt.hashSync("not-a-real-password", COST);
export async function verifyPassword(plain: string, hash: string | null | undefined): Promise<boolean> {
  const ok = await bcrypt.compare(plain, hash ?? DUMMY);
  return hash ? ok : false;
}
