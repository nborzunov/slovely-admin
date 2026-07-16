import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    restoreMocks: true,
    include: ["typescript/tests/**/*.test.ts"],
  },
});
