import { PrismaClient } from "@prisma/client";

// The unscoped client sees every organization's rows. Only tenant resolution, auth lookups that
// must cross the tenant boundary, the platform admin and the seed may use it; app code uses
// `prisma` from "@/lib/prisma", which is limited to the current organization.
const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

export const rootPrisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = rootPrisma;
}
