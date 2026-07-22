import { execSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync } from "node:fs";
import path from "node:path";

/**
 * E2E global setup:
 *  1. apply migrations to the TEST database
 *  2. boot the standalone production server on :3400 against that database
 * Teardown kills the server.
 */
let server: ChildProcess | null = null;

const BASE = "http://localhost:3400";

async function waitForServer(timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${BASE}/login`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("E2E server did not become ready on :3400");
}

export default async function setup(): Promise<() => void> {
  const databaseUrl =
    process.env.TEST_DATABASE_URL ??
    "postgresql://postgres@localhost:5432/tender_test";

  execSync("pnpm exec prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "inherit",
  });

  const standalone = path.join(process.cwd(), ".next/standalone");
  if (!existsSync(path.join(standalone, "server.js"))) {
    throw new Error(
      "Missing .next/standalone — run `pnpm build` before `pnpm test:e2e`",
    );
  }
  // standalone needs static assets + public alongside
  cpSync(
    path.join(process.cwd(), ".next/static"),
    path.join(standalone, ".next/static"),
    { recursive: true },
  );
  const publicDir = path.join(process.cwd(), "public");
  if (existsSync(publicDir)) {
    cpSync(publicDir, path.join(standalone, "public"), { recursive: true });
  }

  server = spawn("node", [path.join(standalone, "server.js")], {
    env: {
      ...process.env,
      PORT: "3400",
      HOSTNAME: "127.0.0.1",
      DATABASE_URL: databaseUrl,
      AUTH_SECRET: "test-secret-e2e-0123456789abcdef0123456789",
      NODE_ENV: "production",
    },
    stdio: "ignore",
  });

  await waitForServer();
  console.log("E2E server ready on :3400");

  return () => {
    server?.kill("SIGTERM");
  };
}
