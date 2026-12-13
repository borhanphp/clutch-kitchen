import { NextResponse } from "next/server";
import { rootPrisma } from "@/lib/prisma-root";

// For the Docker healthcheck and uptime monitoring: 200 when the app can reach the database.
export async function GET() {
  try {
    await rootPrisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
