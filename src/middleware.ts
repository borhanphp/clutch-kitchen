import { withAuth } from "next-auth/middleware";

export default withAuth({ pages: { signIn: "/login" } });

// Everything except the public landing page at "/", the login page, auth/API routes and static assets requires a session.
export const config = {
  matcher: ["/((?!login|api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|ico|jpg|webp)$).+)"],
};
