import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Stress run (npm run stress): large meshes, timings, memory. Not part of npm test. */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["**/*.stress.ts"],
    exclude: ["node_modules/**", ".next/**", ".chizma_pub/**"],
    pool: "forks",
    execArgv: ["--expose-gc", "--max-old-space-size=6144"],
    fileParallelism: false,
    testTimeout: 30 * 60_000,
  },
});
