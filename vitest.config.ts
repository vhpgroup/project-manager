import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

// Unit tests: pure logic, no database required.
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    name: "unit",
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "src/**/*.unit.test.ts"],
    env: {
      AUTH_SECRET: "test-secret-unit-tests-0123456789abcdef0123456789",
      SESSION_TTL_HOURS: "168",
      BUSINESS_TIMEZONE: "Asia/Ho_Chi_Minh",
      DEFAULT_CURRENCY: "VND",
    },
  },
});
