import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { withAuth, type NextRequestWithAuth } from "next-auth/middleware";
import { parseHost } from "@/lib/host";

// Restaurant pages need a signed-in staff member. API routes check their own sessions, so they pass
// straight through. The platform admin is a separate app (../admin); the admin host never reaches this one.
const staffAuth = withAuth({ pages: { signIn: "/login" } });

// Pages anyone may open on a restaurant's domain: the storefront ("/"), order tracking and sign-in.
const PUBLIC = [/^\/$/, /^\/login(?:\/|$)/, /^\/track\//];

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  const host = parseHost(req.headers.get("host"));
  const { pathname } = req.nextUrl;

  if (host.kind === "admin") return new NextResponse("Not found", { status: 404 });
  if (pathname.startsWith("/api/") || PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();
  return staffAuth(req as NextRequestWithAuth, event);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|ico|jpg|jpeg|webp|txt|xml)$).*)"],
};
