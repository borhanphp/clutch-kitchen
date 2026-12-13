import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { withAuth, type NextRequestWithAuth } from "next-auth/middleware";
import { appOrigin, parseHost } from "@/lib/host";

// The software lives on one host (app.clutchkitchenbd.com), where every restaurant signs in and the session
// says whose data it is. Its pages need a signed-in staff member; API routes check their own sessions.
// A restaurant's own domain only serves its online ordering page and order tracking; anything else there
// is sent to the app. The platform admin is a separate app (../admin); the admin host never reaches this one.
const staffAuth = withAuth({ pages: { signIn: "/login" } });

// Pages anyone may open on the app host.
const PUBLIC = [/^\/$/, /^\/login(?:\/|$)/, /^\/track\//];
// What a restaurant's own domain serves: its ordering page, order tracking and the APIs behind them.
const RESTAURANT_DOMAIN = [/^\/$/, /^\/track\//, /^\/api\//];

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  const rawHost = req.headers.get("host");
  const host = parseHost(rawHost);
  const { pathname, search } = req.nextUrl;

  if (host.kind === "admin") return new NextResponse("Not found", { status: 404 });
  if (host.kind === "slug" || host.kind === "custom") {
    if (RESTAURANT_DOMAIN.some((re) => re.test(pathname))) return NextResponse.next();
    return NextResponse.redirect(`${appOrigin(rawHost)}${pathname}${search}`);
  }
  if (pathname.startsWith("/api/") || PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();
  return staffAuth(req as NextRequestWithAuth, event);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|ico|jpg|jpeg|webp|txt|xml)$).*)"],
};
