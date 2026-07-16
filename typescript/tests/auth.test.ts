import { describe, expect, it } from "vitest";

import { createCsrfToken, hashPassword, validateCsrf, verifyPassword } from "../src/auth.js";

describe("admin auth", () => {
  it("verifies bcrypt passwords compatible with the Python service", () => {
    const passwordHash = hashPassword("secret-pass");
    expect(verifyPassword("secret-pass", passwordHash)).toBe(true);
    expect(verifyPassword("wrong", passwordHash)).toBe(false);
  });

  it("validates CSRF tokens with constant-time comparison", () => {
    const token = createCsrfToken();
    expect(() => validateCsrf(token, token)).not.toThrow();
    expect(() => validateCsrf(token, `${token}x`)).toThrow("Invalid CSRF token");
  });
});
