import { z } from "zod";

const booleanEnv = z
  .enum(["0", "1", "false", "true", "no", "yes", "off", "on"])
  .optional()
  .transform((value) =>
    value === undefined ? undefined : ["1", "true", "yes", "on"].includes(value),
  );

const envSchema = z.object({
  ADMIN_USERNAME: z.string().min(1),
  ADMIN_PASSWORD: z.string().min(1).optional(),
  ADMIN_PASSWORD_HASH: z.string().min(1).optional(),
  ADMIN_SESSION_SECRET: z.string().min(16),
  ADMIN_SESSION_HTTPS_ONLY: booleanEnv,
  SLOVELY_REST_URL: z.string().min(1).default("http://localhost:8080"),
  ADMIN_REST_API_TOKEN: z.string().min(1).optional(),
  SLOVELY_REST_API_TOKEN: z.string().min(1).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(8000),
  ADMIN_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  RAILWAY_ENVIRONMENT: z.string().optional(),
  RAILWAY_PROJECT_ID: z.string().optional(),
});

export type AdminConfig = {
  adminUsername: string;
  adminPassword?: string;
  adminPasswordHash?: string;
  adminSessionSecret: string;
  adminSessionHttpsOnly: boolean;
  slovelyRestUrl: string;
  slovelyRestApiToken: string;
  port: number;
};

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AdminConfig {
  const parsed = envSchema.parse(environment);
  const isRailway = Boolean(parsed.RAILWAY_ENVIRONMENT || parsed.RAILWAY_PROJECT_ID);
  let restUrl = parsed.SLOVELY_REST_URL.trim().replace(/\/$/, "");
  if (!restUrl.includes("://")) restUrl = `http://${restUrl}`;
  const parsedRestUrl = new URL(restUrl);
  if (isRailway && ["localhost", "127.0.0.1"].includes(parsedRestUrl.hostname)) {
    throw new Error(
      "SLOVELY_REST_URL must point at the slovely-rest Railway service, not localhost",
    );
  }
  if (parsedRestUrl.hostname.endsWith(".railway.internal") && !parsedRestUrl.port) {
    parsedRestUrl.port = "8080";
    restUrl = parsedRestUrl.toString().replace(/\/$/, "");
  }
  const token = parsed.ADMIN_REST_API_TOKEN ?? parsed.SLOVELY_REST_API_TOKEN;
  if (!token) throw new Error("ADMIN_REST_API_TOKEN or SLOVELY_REST_API_TOKEN is required");
  if (!parsed.ADMIN_PASSWORD && !parsed.ADMIN_PASSWORD_HASH) {
    throw new Error("ADMIN_PASSWORD or ADMIN_PASSWORD_HASH is required");
  }
  return {
    adminUsername: parsed.ADMIN_USERNAME,
    ...(parsed.ADMIN_PASSWORD ? { adminPassword: parsed.ADMIN_PASSWORD } : {}),
    ...(parsed.ADMIN_PASSWORD_HASH
      ? { adminPasswordHash: parsed.ADMIN_PASSWORD_HASH.trim().replace(/^['"]|['"]$/g, "") }
      : {}),
    adminSessionSecret: parsed.ADMIN_SESSION_SECRET,
    adminSessionHttpsOnly: parsed.ADMIN_SESSION_HTTPS_ONLY ?? isRailway,
    slovelyRestUrl: restUrl,
    slovelyRestApiToken: token,
    port: environment.PORT ? parsed.PORT : (parsed.ADMIN_PORT ?? parsed.PORT),
  };
}
