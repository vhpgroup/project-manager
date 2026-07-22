import { PrismaClient } from "@/generated/prisma";

/**
 * Prisma client singleton. In dev, Next.js hot-reload would otherwise create
 * a new client (and connection pool) on every reload.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

/**
 * Transaction client type: what services receive so they can run inside or
 * outside an interactive transaction.
 */
export type DbClient = Parameters<
  Parameters<PrismaClient["$transaction"]>[0]
>[0];
