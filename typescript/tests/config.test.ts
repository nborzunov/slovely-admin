import { describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";

const base = {
  ADMIN_USERNAME: "admin",
  ADMIN_PASSWORD: "secret",
  ADMIN_SESSION_SECRET: "long-enough-session-secret",
  SLOVELY_REST_API_TOKEN: "token",
};

describe("admin configuration compatibility", () => {
  it("normalizes Railway private URLs and defaults secure cookies on Railway", () => {
    const config = loadConfig({
      ...base,
      SLOVELY_REST_URL: "slovely-rest.railway.internal",
      RAILWAY_ENVIRONMENT: "production",
    });
    expect(config.slovelyRestUrl).toBe("http://slovely-rest.railway.internal:8080");
    expect(config.adminSessionHttpsOnly).toBe(true);
  });

  it("rejects localhost REST URLs on Railway", () => {
    expect(() =>
      loadConfig({
        ...base,
        SLOVELY_REST_URL: "http://localhost:8080",
        RAILWAY_PROJECT_ID: "project",
      }),
    ).toThrow("SLOVELY_REST_URL");
  });

  it("honors explicit cookie and legacy port settings", () => {
    const config = loadConfig({
      ...base,
      SLOVELY_REST_URL: "http://rest:8080/",
      RAILWAY_ENVIRONMENT: "production",
      ADMIN_SESSION_HTTPS_ONLY: "false",
      ADMIN_PORT: "9000",
    });
    expect(config.adminSessionHttpsOnly).toBe(false);
    expect(config.slovelyRestUrl).toBe("http://rest:8080");
    expect(config.port).toBe(9000);
  });
});
