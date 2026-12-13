import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { errorResponse, parseBody } from "@/lib/api";
import { matchAccounts } from "@/lib/login-accounts";

const schema = z.object({ login: z.string().trim().min(1).max(120), password: z.string().min(1).max(200) });

/**
 * The restaurants a login works in, for the sign-in form's "which restaurant?" step. Only restaurants
 * where the password matched are listed, so it reveals nothing to someone without the password.
 * Shares the sign-in rate limit.
 */
export async function POST(req: NextRequest) {
  try {
    const { login, password } = await parseBody(req, schema);
    const result = await matchAccounts(login, password);
    if (result.status === "locked") return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
    if (result.status === "inactive") return NextResponse.json({ error: "This account has been deactivated." }, { status: 403 });
    if (result.status === "none") return NextResponse.json({ error: "Those sign-in details don't match." }, { status: 401 });
    return NextResponse.json({
      restaurants: result.accounts.map((a) => ({ id: a.orgId, name: a.orgName, slug: a.orgSlug })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
