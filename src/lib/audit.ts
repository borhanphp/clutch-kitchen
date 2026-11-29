import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type Db = PrismaClient | Prisma.TransactionClient;

export function audit(
  entry: { userId: string; action: string; entity: string; entityId?: string; summary: string },
  db: Db = prisma,
) {
  return db.auditLog.create({ data: entry });
}
