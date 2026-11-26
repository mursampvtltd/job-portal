import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: { alias: { "@shared": path.resolve("shared"), "@": path.resolve("src") } },
  test: { include: ["tests/**/*.test.ts"] },
});
