import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";

/**
 * The health probe is called by Docker HEALTHCHECK / Coolify without a
 * session — it must answer without auth and report database reachability.
 */
describe("health endpoint", () => {
  it("returns 200 with db up (no auth required)", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; db: string };
    expect(body).toEqual({ status: "ok", db: "up" });
  });
});
