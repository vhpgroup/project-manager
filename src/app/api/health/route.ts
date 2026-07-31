import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/**
 * Liveness/readiness probe for Docker HEALTHCHECK, Coolify and uptime
 * monitors. Unauthenticated by design (the prober has no session) and
 * reveals nothing beyond up/down. Listed in middleware PUBLIC_PATHS.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", db: "up" });
  } catch {
    return NextResponse.json(
      { status: "degraded", db: "down" },
      { status: 503 },
    );
  }
}
