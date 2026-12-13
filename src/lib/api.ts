import { NextResponse, type NextRequest } from "next/server";
import { getServerSession, type Session } from "next-auth";
import { Prisma } from "@prisma/client";
import { ZodError, type ZodType } from "zod";
import { authOptions } from "@/lib/auth";
import { can, type Capability } from "@/lib/permissions";
import { RangeInputError } from "@/lib/dates";
import { getTenant, NoTenantError } from "@/lib/tenant";
import { NoBranchError } from "@/lib/branch";
import { isReadOnly } from "@/lib/plans";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Handler<P> = (args: {
  req: NextRequest;
  params: P;
  session: Session;
}) => Promise<unknown>;

export function route<P extends Record<string, string> = Record<string, never>>(
  capability: Capability | null,
  handler: Handler<P>,
  // allowSuspended: a POST that changes nothing of the restaurant's data (picking a branch, signing out).
  options: { allowSuspended?: boolean } = {},
) {
  return async (req: NextRequest, ctx: { params: Promise<P> }) => {
    try {
      const session = await getServerSession(authOptions);
      const tenant = await getTenant();
      // A session only counts on its own organization's domains.
      if (!session?.user?.id || !session.user.active || !tenant || tenant.id !== session.user.orgId) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      if (capability && !can(session.user.role, capability)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      // A suspended account keeps its data readable (reports, exports) but takes no new orders or edits.
      if (isReadOnly(tenant.status) && !SAFE_METHODS.has(req.method) && !options.allowSuspended) {
        return NextResponse.json(
          { error: "This account is suspended. Contact Clutch Kitchen to reactivate it." },
          { status: 402 },
        );
      }
      const params = ((await ctx?.params) ?? {}) as P;
      const result = await handler({ req, params, session });
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "Request body must be valid JSON");
  }
  return schema.parse(raw);
}

export function errorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof NoTenantError) {
    return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
  }
  if (error instanceof NoBranchError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    const field = issue?.path.join(".");
    return NextResponse.json(
      { error: field ? `${field}: ${issue.message}` : (issue?.message ?? "Invalid input") },
      { status: 400 },
    );
  }
  if (error instanceof RangeInputError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      const target = (error.meta?.target as string[] | undefined)?.join(", ");
      return NextResponse.json(
        { error: target ? `A record with this ${target} already exists` : "Duplicate record" },
        { status: 409 },
      );
    }
    if (error.code === "P2025") {
      return NextResponse.json({ error: "Record not found" }, { status: 404 });
    }
    if (error.code === "P2028" || error.code === "P2034") {
      return NextResponse.json(
        { error: "The system is busy with other orders. Please try again." },
        { status: 503 },
      );
    }
    if (error.code === "P2003") {
      return NextResponse.json(
        { error: "This record is still used elsewhere and cannot be removed" },
        { status: 409 },
      );
    }
  }
  console.error(error);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}
