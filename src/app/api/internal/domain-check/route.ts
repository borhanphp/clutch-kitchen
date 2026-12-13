import { NextResponse, type NextRequest } from "next/server";
import { rootPrisma } from "@/lib/prisma-root";
import { parseHost } from "@/lib/host";

// Caddy's on-demand TLS "ask" endpoint: Caddy requests a certificate for a hostname only if this answers 200.
// Without it, anyone could point domains at the server and make it request certificates for them.
// Caddy calls it from inside the Docker network; it is not secret, but it only says yes or no.
export async function GET(req: NextRequest) {
  const domain = (req.nextUrl.searchParams.get("domain") ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (!domain) return new NextResponse("missing domain", { status: 400 });
  const host = parseHost(domain);
  let ok = false;
  if (host.kind === "marketing" || host.kind === "admin" || host.kind === "portal") {
    ok = true;
  } else if (host.kind === "slug") {
    ok = !!(await rootPrisma.organization.findFirst({ where: { slug: host.slug, status: { not: "CANCELLED" } }, select: { id: true } }));
  } else {
    ok = !!(await rootPrisma.domain.findFirst({
      where: { hostname: host.hostname, verifiedAt: { not: null }, organization: { status: { not: "CANCELLED" } } },
      select: { id: true },
    }));
  }
  return new NextResponse(ok ? "ok" : "unknown domain", { status: ok ? 200 : 404 });
}
