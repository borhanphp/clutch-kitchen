import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, parseBody, route } from "@/lib/api";
import { BRANCH_COOKIE, getUserBranches } from "@/lib/branch";

const schema = z.object({ branchId: z.string().min(1) });

/** Switches the branch this browser works in. Only a branch the user may use is accepted. */
export const POST = route(
  null,
  async ({ req }) => {
    const { branchId } = await parseBody(req, schema);
    const branch = (await getUserBranches()).find((b) => b.id === branchId);
    if (!branch) throw new ApiError(404, "Branch not found");
    const res = NextResponse.json(branch);
    res.cookies.set(BRANCH_COOKIE, branch.id, {
      httpOnly: true,
      sameSite: "lax",
      secure: req.nextUrl.protocol === "https:",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    return res;
  },
  { allowSuspended: true },
);
