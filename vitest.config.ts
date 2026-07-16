import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    globals: true,
    css: true,
    exclude: ["node_modules", ".next", "e2e", "src/generated"],
    // Integration tests share one real dev database (ARCHITECTURE.md §15) with per-file
    // `beforeEach` truncation of shared tables (User, Organization, ...) — running test files in
    // parallel would let one file's cleanup race another's in-flight test. Correctness over
    // speed for this small a suite.
    fileParallelism: false,
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      exclude: ["node_modules", "src/generated", "e2e", "**/*.config.*", "src/components/ui/**"],
    },
  },
});
