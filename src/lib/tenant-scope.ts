import { Prisma } from "@prisma/client";

// Rewrites the arguments of one Prisma query so it only touches rows of one organization.
// Pure (no I/O) so it can be unit tested; src/lib/prisma.ts applies it to every query.

type Args = Record<string, unknown>;

type ModelInfo = {
  tenant: boolean;
  // relation field name → the model it points at
  relations: Map<string, string>;
  // relations whose foreign key is a column of this model (e.g. Order.branch via branchId)
  owning: Set<string>;
};

const MODELS: Map<string, ModelInfo> = new Map(
  Prisma.dmmf.datamodel.models.map((m) => [
    m.name,
    {
      tenant: m.fields.some((f) => f.name === "organizationId" && f.kind === "scalar"),
      relations: new Map(m.fields.filter((f) => f.kind === "object").map((f) => [f.name, f.type])),
      owning: new Set(m.fields.filter((f) => f.kind === "object" && f.relationFromFields?.length).map((f) => f.name)),
    },
  ]),
);

export function isTenantModel(model: string) {
  return MODELS.get(model)?.tenant ?? false;
}

const FILTERED = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "delete",
  "deleteMany",
  "upsert",
]);
const CREATES = new Set(["create", "createMany", "createManyAndReturn"]);

export class TenantScopeError extends Error {}

const isObject = (v: unknown): v is Args => typeof v === "object" && v !== null && !Array.isArray(v);

/** Returns new args for `model.operation(args)` limited to `orgId`. Non-tenant models pass through. */
export function scopeArgs(model: string, operation: string, args: Args | undefined, orgId: string): Args | undefined {
  if (!isTenantModel(model)) return args;
  if (!orgId) throw new TenantScopeError(`No organization for ${model}.${operation}`);
  const a: Args = { ...(args ?? {}) };

  if (FILTERED.has(operation)) {
    a.where = { ...(isObject(a.where) ? a.where : {}), organizationId: orgId };
  }
  if (operation === "create") {
    a.data = stampCreate(model, a.data, orgId);
  } else if (operation === "createMany" || operation === "createManyAndReturn") {
    a.data = toList(a.data).map((row) => stampCreate(model, row, orgId));
  } else if (operation === "upsert") {
    a.create = stampCreate(model, a.create, orgId);
    a.update = stampUpdate(model, a.update, orgId);
  } else if (operation === "update" || operation === "updateMany" || operation === "updateManyAndReturn") {
    a.data = stampUpdate(model, a.data, orgId);
  } else if (!FILTERED.has(operation) && !CREATES.has(operation)) {
    throw new TenantScopeError(`Operation ${model}.${operation} is not tenant-scoped`);
  }
  return a;
}

const toList = (v: unknown): Args[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]) as Args[];

/** Puts the organization on a row being created, and on every row created inside it. */
function stampCreate(model: string, data: unknown, orgId: string): Args {
  if (!isObject(data)) throw new TenantScopeError(`Missing data for ${model}.create`);
  const info = MODELS.get(model)!;
  const out: Args = stampNested(info, data, orgId);
  if (info.tenant) {
    // Prisma takes a row's own foreign keys either as scalars (unchecked input, e.g. branchId) or as
    // relation objects (checked input, e.g. branch: { connect }), never mixed. Nested writes to child
    // rows (items: { create }) are allowed in both, so only owning relations decide.
    const checked = Object.keys(data).some((k) => info.owning.has(k) && k !== "organization");
    delete out.organizationId;
    delete out.organization;
    if (checked) out.organization = { connect: { id: orgId } };
    else out.organizationId = orgId;
  }
  return out;
}

/** An update cannot move a row to another organization; rows it creates in nested writes are stamped. */
function stampUpdate(model: string, data: unknown, orgId: string): Args {
  if (!isObject(data)) return data as Args;
  const info = MODELS.get(model)!;
  const out = stampNested(info, data, orgId);
  delete out.organizationId;
  delete out.organization;
  return out;
}

function stampNested(info: ModelInfo, data: Args, orgId: string): Args {
  const out: Args = { ...data };
  for (const [field, value] of Object.entries(data)) {
    const target = info.relations.get(field);
    if (!target || !isObject(value) || !isTenantModel(target)) continue;
    out[field] = nestedWrite(target, value, orgId);
  }
  return out;
}

function nestedWrite(target: string, ops: Args, orgId: string): Args {
  const out: Args = { ...ops };
  const each = (v: unknown, fn: (x: Args) => Args) => (Array.isArray(v) ? v.map((x) => fn(x as Args)) : fn(v as Args));

  if (ops.create !== undefined) out.create = each(ops.create, (x) => stampCreate(target, x, orgId));
  if (isObject(ops.createMany)) {
    out.createMany = { ...ops.createMany, data: toList(ops.createMany.data).map((x) => stampCreate(target, x, orgId)) };
  }
  if (ops.connectOrCreate !== undefined) {
    out.connectOrCreate = each(ops.connectOrCreate, (x) => ({
      ...x,
      where: { ...(x.where as Args), organizationId: orgId },
      create: stampCreate(target, x.create, orgId),
    }));
  }
  if (ops.upsert !== undefined) {
    out.upsert = each(ops.upsert, (x) => ({
      ...x,
      create: stampCreate(target, x.create, orgId),
      update: stampUpdate(target, x.update, orgId),
    }));
  }
  return out;
}
