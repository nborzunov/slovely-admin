import { randomBytes, timingSafeEqual } from "node:crypto";

import bcrypt from "bcryptjs";

export class CsrfError extends Error {}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 12);
}

export function verifyPassword(password: string, passwordHash: string): boolean {
  return bcrypt.compareSync(password, passwordHash);
}

export function createCsrfToken(): string {
  return randomBytes(32).toString("base64url");
}

export function validateCsrf(expected: string | undefined, submitted: string | undefined): void {
  if (!expected || !submitted) throw new CsrfError("Invalid CSRF token");
  const expectedBuffer = Buffer.from(expected);
  const submittedBuffer = Buffer.from(submitted);
  if (
    expectedBuffer.length !== submittedBuffer.length ||
    !timingSafeEqual(expectedBuffer, submittedBuffer)
  ) {
    throw new CsrfError("Invalid CSRF token");
  }
}
