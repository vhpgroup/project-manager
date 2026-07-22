import { execSync } from "node:child_process";

/**
 * Integration test global setup: apply all migrations to the TEST database
 * before any test runs. Uses `prisma migrate deploy`, i.e. the exact same
 * migration path as production.
 */
export default function setup(): void {
  const databaseUrl =
    process.env.TEST_DATABASE_URL ??
    "postgresql://postgres@localhost:5432/tender_test";

  execSync("pnpm exec prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "inherit",
  });
}
