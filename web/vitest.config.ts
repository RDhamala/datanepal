import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The chart views are tested as data: every table row, for every place.
  // Next owns the real build, so the test runner needs its own JSX and alias.
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: {
    // Node environment: everything under test is build-time data code, not
    // browser code. Component rendering is verified in the browser instead.
    environment: "node",
    include: ["lib/**/*.test.ts"],
    coverage: { include: ["lib/**/*.ts"], exclude: ["lib/**/*.test.ts"] },
  },
});
