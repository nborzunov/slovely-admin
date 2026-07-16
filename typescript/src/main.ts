import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

try {
  process.loadEnvFile(".env.defaults");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
const config = loadConfig();
const app = createApp(config);

await app.listen({ host: "0.0.0.0", port: config.port });
