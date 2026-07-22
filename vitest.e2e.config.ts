import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

/**
 * E2E tests: drive the REAL production build (standalone server) through a
 * headless browser against the test database.
 * Prereq: `pnpm build` must have produced .next/standalone.
 */
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres@localhost:5432/tender_test";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    name: "e2e",
    environment: "node",
    include: ["tests/e2e/**/*.test.ts"],
    globalSetup: ["tests/e2e/global-setup.ts"],
    pool: "threads",
    poolOptions: { threads: { singleThread: true } },
    testTimeout: 120000,
    hookTimeout: 180000,
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      TEST_DATABASE_URL,
      AUTH_SECRET: "test-secret-e2e-0123456789abcdef0123456789",
      SESSION_TTL_HOURS: "168",
      BUSINESS_TIMEZONE: "Asia/Ho_Chi_Minh",
      DEFAULT_CURRENCY: "VND",
      E2E_BASE_URL: "http://localhost:3400",
    },
  },
});
