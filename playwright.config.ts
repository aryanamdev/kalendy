import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

/** ARCHITECTURE.md §15: e2e reads verification/invite links from a test-only mailbox file
 * instead of a real inbox — see src/server/email/test-capture-provider.ts. Tests filter by the
 * exact (unique, randomly-generated) recipient address, so concurrent specs appending to the
 * same file is safe. */
export const EMAIL_TEST_CAPTURE_FILE = path.resolve(__dirname, ".e2e-mailbox.jsonl");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    env: { EMAIL_TEST_CAPTURE_FILE },
  },
});
