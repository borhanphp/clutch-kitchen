import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { appOrigin, parseHost } from "@/lib/host";

// The software lives on one host (app.clutchkitchenbd.com), where every restaurant signs in and the session
// says whose data it is. Its pages need a signed-in staff member; API routes check their own sessions.
// A restaurant's own domain only serves its online ordering page and order tracking; anything else there
// is sent to the app. The platform admin is a separate app (../admin); the admin host never reaches this one.
// next-auth's own withAuth picks the session cookie's name from NEXTAUTH_URL, which is not set (see
// .env.example), so over https it looks for "next-auth.session-token" while sign-in wrote
// "__Secure-next-auth.session-token". It then sent signed-in staff to /login, which sent them back to
// /dashboard, forever. Read whichever of the two cookies the browser actually has.
const SECURE_COOKIE = "__Secure-next-auth.session-token";

async function staffAuth(req: NextRequest) {
  const token = await getToken({
    req,
    secret: process.env.NEXTAUTH_SECRET,
    secureCookie: req.cookies.has(SECURE_COOKIE),
  });
  if (token) return NextResponse.next();
  const signIn = new URL("/login", req.nextUrl.origin);
  signIn.searchParams.set("callbackUrl", `${req.nextUrl.pathname}${req.nextUrl.search}`);
  return NextResponse.redirect(signIn);
}

// Pages anyone may open on the app host.
const PUBLIC = [/^\/$/, /^\/login(?:\/|$)/, /^\/track\//];
// What a restaurant's own domain serves: its ordering page, order tracking and the APIs behind them.
const RESTAURANT_DOMAIN = [/^\/$/, /^\/track\//, /^\/api\//];

export default async function middleware(req: NextRequest) {
  const rawHost = req.headers.get("host");
  const host = parseHost(rawHost);
  const { pathname, search } = req.nextUrl;

  if (host.kind === "admin") return new NextResponse("Not found", { status: 404 });
  if (host.kind === "slug" || host.kind === "custom") {
    if (RESTAURANT_DOMAIN.some((re) => re.test(pathname))) return NextResponse.next();
    return NextResponse.redirect(`${appOrigin(rawHost)}${pathname}${search}`);
  }
  if (pathname.startsWith("/api/") || PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();
  return staffAuth(req);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|ico|jpg|jpeg|webp|txt|xml)$).*)"],
};
