import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

// Integration tests: run against a real PostgreSQL test database.
// The global setup applies migrations; tests are responsible for resetting
// tables via tests/helpers/db.ts. Single-threaded to avoid cross-test
// interference on shared tables.
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres@localhost:5432/tender_test";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    name: "integration",
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["tests/helpers/global-setup.ts"],
    pool: "threads",
    poolOptions: {
      threads: {
        singleThread: true,
      },
    },
    testTimeout: 30000,
    hookTimeout: 60000,
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      TEST_DATABASE_URL,
      AUTH_SECRET: "test-secret-integration-0123456789abcdef0123456789",
      SESSION_TTL_HOURS: "168",
      BUSINESS_TIMEZONE: "Asia/Ho_Chi_Minh",
      DEFAULT_CURRENCY: "VND",
    },
  },
});
