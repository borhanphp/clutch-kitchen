# Clutch Kitchen → multi-tenant SaaS plan

Goal: one deployment and one database, on our own VPS, serve every customer. Each customer is an **Organization** (one restaurant brand) with its own domain, and an organization runs one or more **Branches**.

```
Platform (Clutch Kitchen / Muktodhara)
└── Organization  "Kacchi Ghor"        kacchi-ghor.clutchkitchenbd.com, pos.kacchighor.com
    ├── Branch    "Dhanmondi"
    ├── Branch    "Uttara"
    └── Branch    "Central kitchen"
```

## 1. Where the current code stands

| Area | Today | Has to change |
|---|---|---|
| Schema | 38 models, no tenant column | `organizationId` on every tenant table, `branchId` on branch records |
| Unique keys | `User.email`, `Category.name`, `Supplier.name`, `InventoryItem.name`, `DiningTable.name`, `Customer.phoneKey`, `Order.orderNumber`, `PurchaseOrder.number` are global | Scope to organization or branch |
| Settings | one row, `id = "default"` | one row per organization, plus branch settings |
| Stock | `InventoryItem.quantity` holds the only stock figure | stock per branch (`BranchStock`) |
| Order numbers | `Counter` rows are global | counters per branch |
| Data access | 74 files import `prisma` directly | every query must be filtered by organization |
| Auth | next-auth JWT with `id` and `role`, one signing secret | token carries `orgId`, checked against the domain being visited |
| In-memory caches | `user-cache`, `rate-limit`, settings | key by organization |
| Routing | `/` is the marketing page, everything else is the app | the domain decides: marketing, platform admin, or a restaurant |

## 2. Core decisions (recommended)

1. **Shared database with an `organizationId` column**, not a database or schema per customer. Cheapest to run at ৳১,৫০০/month, and one migration upgrades everyone.
2. **`organizationId` on every tenant table, including child tables** (OrderItem, Payment, RecipeIngredient…). Then isolation can be enforced the same way everywhere, and Postgres row-level security can be added later without touching the code.
3. **Isolation is enforced centrally, not by remembering `where` clauses.** Requests get the database through `getDb()`, a Prisma Client extension bound to the current organization. It adds `organizationId` to every read, update and delete, and stamps it on every create. A test suite then tries cross-tenant access on every API route.
4. **The organization is resolved from the hostname**, never from a request parameter. A session token from one organization's domain is rejected on another's.
5. **Branches are a permission and filtering concern inside the organization.** Wrong-branch access is a bug. Wrong-organization access is a data breach, so only the organization boundary gets the hard guarantee.

## 3. What belongs to the organization and what belongs to a branch

**Organization level (shared by all branches)**
- Brand settings: name, logo, currency, locale, timezone, language, default tax rate, loyalty rules
- Menu: Category, MenuItem, Modifier, combos, recipes, PriceRule
- Inventory catalogue: InventoryItem (name, unit, recipe use, shelf life). This is the definition of the item, not its quantity.
- Suppliers and supplier payments (`branchId` optional)
- Customers and loyalty. A guest is the restaurant's guest at any branch. `LoyaltyEntry.branchId` records where points were earned.
- Users, with access to some or all branches
- Audit log (`branchId` optional)

**Branch level**
- Orders, payments, refunds, the kitchen display
- Dining tables
- Cash shifts and cash movements
- Stock quantities, stock movements, batches and expiry, stock counts, usage logs, prep batches
- Purchases and purchase orders (goods arrive at a branch)
- Expenses (`branchId` optional, so head-office costs can be org-wide)
- Order and purchase-order numbering

**Per-branch overrides of org data**
- `BranchMenuItem(branchId, menuItemId, available, priceOverride?)`: Uttara can stop selling an item or charge more for it
- `PriceRule.branchId?`: a happy hour at one branch only
- `BranchSetting`: address, phone, receipt footer, BIN/VAT number, tax-rate override, `requireShift`, `allowNegativeStock`, `stockDeductionMode`

## 4. Schema changes (sketch)

```prisma
model Organization {
  id           String       @id @default(cuid())
  slug         String       @unique          // kacchi-ghor → kacchi-ghor.clutchkitchenbd.com
  name         String
  plan         Plan         @default(BASIC)
  status       OrgStatus    @default(TRIAL)  // TRIAL, ACTIVE, PAST_DUE, SUSPENDED, CANCELLED
  paidUntil    DateTime?
  installPaid  Boolean      @default(false)
  createdAt    DateTime     @default(now())
  branches     Branch[]
  domains      Domain[]
  // + settings fields moved from Setting, or a 1:1 OrgSetting
}

model Branch {
  id             String   @id @default(cuid())
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  name           String
  code           String          // "DHN", printed on receipts and order numbers
  address        String?
  phone          String?
  active         Boolean  @default(true)
  // per-branch overrides: taxRate?, receiptFooter?, requireShift?, ...
  @@unique([organizationId, code])
}

model Domain {
  id             String     @id @default(cuid())
  hostname       String     @unique        // kacchi-ghor.clutchkitchenbd.com or pos.kacchighor.com
  organizationId String
  kind           DomainKind                // SUBDOMAIN | CUSTOM
  verifiedAt     DateTime?
  isPrimary      Boolean    @default(false)
}

model BranchStock {
  organizationId  String
  branchId        String
  inventoryItemId String
  quantity        Decimal  @db.Decimal(12, 3)
  unitCost        Decimal  @db.Decimal(10, 4)   // moving average per branch
  reorderLevel    Decimal  @db.Decimal(12, 3)
  parLevel        Decimal? @db.Decimal(12, 3)
  @@id([branchId, inventoryItemId])
}

model UserBranch {          // which branches a non-owner may work in
  userId   String
  branchId String
  @@id([userId, branchId])
}

enum Plan { BASIC STANDARD PREMIUM }
```

Changes to existing models:
- Every tenant model gets `organizationId String` and `@@index([organizationId, ...])`, leading any existing index.
- Branch records (`Order`, `Shift`, `DiningTable`, `Purchase`, `PurchaseOrder`, `StockMovement`, `StockBatch`, `StockCount`, `UsageLog`, `Refund`, `Expense?`) get `branchId`.
- Unique keys become scoped:
  - `User`: `email`, `phone` and `username` all become optional, but at least one is required. Each is unique within the organization: `@@unique([organizationId, email])`, `@@unique([organizationId, phoneKey])`, `@@unique([organizationId, username])`. `phoneKey` holds the last 10 digits, the same rule `Customer.phoneKey` uses, so `01712…` and `+8801712…` match
  - `Category`, `Supplier`, `InventoryItem`: `@@unique([organizationId, name])`
  - `Customer`: `@@unique([organizationId, phoneKey])`
  - `DiningTable`: `@@unique([branchId, name])`
  - `Order`: `@@unique([branchId, orderNumber])`
  - `PurchaseOrder`: `@@unique([branchId, number])`
- `Counter.id` becomes `"{branchId}:order"` (or the table gets `branchId` + `key`).
- `InventoryItem.quantity`, `unitCost`, `reorderLevel` and `parLevel` move to `BranchStock`. Every place that changes stock (`inventory.ts`, `orders.ts`, `prep.ts`, `refunds.ts`, `stock-count.ts`, `usage.ts`, `purchases`) writes `BranchStock` for the order's or purchase's branch.
- `Setting` becomes `OrgSetting` keyed by `organizationId`. New organizations default to BDT, `bn-BD`, `Asia/Dhaka` and `bn`.
- New `MovementType` values `TRANSFER_OUT` and `TRANSFER_IN` (phase 6).

## 5. Request flow

```
request ──► middleware: read Host
              ├─ clutchkitchenbd.com / www         → marketing site (current landing page)
              ├─ admin.clutchkitchenbd.com         → platform admin
              └─ anything else                   → look up Domain → organization
                                                     unknown or suspended → 404 / "account suspended" page
                                                     set header x-org-id
server code ──► getTenant()      → { org, plan }               (React cache(), per request)
                getSession()     → also checks session.orgId === tenant.id
                getBranch()      → active branch from a cookie, checked against the user's UserBranch rows
                getDb()          → prisma.$extends(tenantScope(org.id))
```

- **Host lookup** is cached in memory for about 60 seconds. Next 15.5 middleware can run on the Node runtime, so it can query Prisma directly, or call a small internal endpoint.
- **Auth:**
  - **Login with mobile, email or username.** The login form has one field, "Mobile, email or username", plus the password:
    - contains `@` → match `email` (lowercased)
    - only digits, `+`, spaces or dashes → normalize to the last 10 digits and match `phoneKey`
    - anything else → match `username` (lowercased)
  - `authorize()` searches only within the organization of the current host. The same mobile number can belong to staff at two different restaurants.
  - The rate-limit key becomes `login:{orgId}:{identifier}`.
  - The JWT gets `orgId`, plus `branchIds` (or "all" for owners).
  - `route()` in `lib/api.ts` and `requireSession()` reject a token whose `orgId` doesn't match the host's organization.
  - Session cookies are per host by default, so a token can't leak between organizations through cookies. The `orgId` check guards against a token copied by hand, since one secret signs every organization's tokens.
- **Roles:**
  - `OWNER`: all branches and consolidated reports.
  - `MANAGER` / `CASHIER`: only the branches in `UserBranch`.
  - Add `BRANCH_MANAGER` later if owners ask for it.
- **Branch switcher** in the dashboard header. The POS, kitchen display, shifts and tables always work on exactly one branch. Reports offer "All branches" for owners.

### `getDb()` scoping rules
- Models with `organizationId`: inject `where.organizationId` on `findMany`, `findFirst`, `findUnique` (extended `where`), `count`, `aggregate`, `groupBy`, `update(Many)` and `delete(Many)`; inject it into `data` on `create(Many)` and `upsert`.
- Nested `connect: { id }` can still point at another organization's record, so the extension cannot catch it. Validate IDs that come from the request (menuItemId, customerId, supplierId, tableId…) with a scoped lookup before writing. The isolation tests below exist to catch exactly this.
- `$queryRaw` (if used) must take `organizationId` explicitly. Grep for it.
- The unscoped `prisma` export is kept only for platform-admin code and the host lookup. An ESLint `no-restricted-imports` rule bans it everywhere else.
- Later hardening: Postgres RLS policies on `organizationId`, with `set_config('app.org_id', …)` per transaction, so even a missed filter returns nothing.

## 6. Domains

Every organization gets `{slug}.clutchkitchenbd.com` free, for example `kacchi-ghor.clutchkitchenbd.com`. **Every package** can also add custom domains at no extra charge, for example `pos.kacchighor.com` or `kacchighor.com`.

Reserved subdomains that no restaurant can take as its slug: `www`, `admin`, `app`, `api`, `tenants`, `mail`, `static`, `status`, `help`.

| Piece | How |
|---|---|
| Subdomains | Wildcard DNS `*.clutchkitchenbd.com → VPS IP`, plus one wildcard TLS certificate. The wildcard certificate needs a Let's Encrypt DNS challenge, so host the `clutchkitchenbd.com` DNS on Cloudflare (the free plan is enough) and build Caddy with the Cloudflare DNS plugin. One wildcard certificate also keeps us clear of Let's Encrypt's limit of 50 certificates per domain per week |
| Custom domain | The owner adds a CNAME `pos.theirdomain.com → tenants.clutchkitchenbd.com`. The admin panel runs a DNS lookup, marks the domain verified, then TLS is issued automatically |
| Server | One VPS running Docker: Caddy (reverse proxy and TLS) → the Next.js app → Postgres. Daily `pg_dump` to off-server storage |
| TLS for custom domains | Caddy `on_demand_tls`. Before issuing a certificate, Caddy calls our `ask` endpoint (`/api/internal/domain-check?domain=`), which allows only verified domains of active organizations. This stops anyone pointing random domains at the server to make it request certificates |
| Apex domains | A root domain such as `kacchighor.com` can't use a CNAME at most registrars. The owner adds an A record to the VPS IP instead; Cloudflare DNS users can use CNAME flattening |
| Local dev | `kacchi.localhost:3000` resolves to 127.0.0.1 in Chrome and Edge, so subdomain routing can be tested without editing the hosts file |
| `NEXTAUTH_URL` | next-auth v4 assumes one base URL. Set `NEXTAUTH_URL_INTERNAL` and build redirect URLs from the request host (`trustHost`-style). The login page builds the callback from the current host |

## 7. Plans, billing and the platform admin

- **Platform admin** (`admin.clutchkitchenbd.com`, separate `PlatformUser` table):
  - Create an organization. The wizard sets the slug, first branch and owner account, and seeds default categories and settings.
  - Change plan, add domains, suspend or reactivate, record payments.
  - Impersonate an organization (read-only by default, always audited).
- **Feature flags by plan:** `can(org.plan, "storefront")`, `can(org.plan, "marketing")`, next to the existing role-based `can()`.
- **Billing records:** `Invoice(orgId, period, monthlyFee, installFee, onlineOrders, platformFee, total, paidAt)`.
  - At month end a job counts storefront orders per organization and applies the tiered fee: up to 500 orders → ৳১০ each, 501–1,500 → ৳৮, above 1,500 → ৳৭.
  - **Branches:** the package price covers one branch. Each extra branch adds a fee per branch per month (amount still to be set, see section 10). The invoice counts active branches on the last day of the month.
  - Payments are recorded by hand at first (bKash or bank). A payment-gateway integration can come later.
- **Overdue accounts:** `PAST_DUE` shows a banner. `SUSPENDED` makes the app read-only (reports and export only), so a restaurant never loses its data mid-service.

## 8. Phases

Rough sizes for one developer who knows this code.

**Phase 1: tenant foundation (3–4 weeks).** The biggest and riskiest phase; nothing else starts before it.
1. Add the `Organization`, `Branch` and `Domain` models. Add `organizationId` and `branchId` as **nullable** columns.
2. Migration: create one organization and one "Main" branch, backfill every row, then make the columns `NOT NULL`.
3. Swap the unique constraints. Move `Setting` → `OrgSetting`. Change `Counter` to per-branch keys. Move the stock fields to `BranchStock`, copying the current quantities into the Main branch.
4. Add `getTenant()`, `getDb()`, the host middleware and the auth changes, including login by mobile, email or username and the optional `phone`/`username` fields on the staff form. Replace `prisma` with `getDb()` in the 74 files, starting with `src/lib/*`. Add the lint rule.
5. Key the in-memory caches (`user-cache`, `rate-limit`, settings) by organization.
6. **Isolation test suite:** seed two organizations and call every API route as organization A using organization B's IDs. Every call must return 404/403. CI fails if a new route has no test.

Exit criterion: the existing restaurant runs unchanged on `main.localhost`, and a second organization on another subdomain cannot see any of its data.

**Phase 2: branches in the app (2–3 weeks)**
- Branch switcher, user access to branches, branch management page for owners.
- POS, kitchen display, tables, shifts, expenses, purchases, stock pages and stock counts all filter by the active branch.
- Reports get a branch filter plus an "All branches" view: sales, profit, stock value and a branch comparison.
- `BranchMenuItem` availability and price overrides; `PriceRule.branchId`.
- Receipts show the branch name, address and code; order numbers look like `DHN-1091`.

**Phase 3: platform admin and billing (2–3 weeks)**
- Admin domain, platform users, the create-organization wizard.
- Plans and feature flags, organization status, suspension behaviour.
- Invoices, including the monthly count of storefront orders.

**Phase 4: domains and production setup (about 1 week)**
- VPS setup with Docker Compose (Caddy, app, Postgres); wildcard DNS and certificate for `*.clutchkitchenbd.com`.
- Custom-domain verification flow in the admin panel; the `ask` endpoint.
- Backups (daily `pg_dump`), monitoring, and per-organization data export.

**Phase 5: storefront for Standard and Premium (3–4 weeks)**
- A public ordering site on the organization's domain (`/` serves the storefront when the plan allows it). The guest picks a branch, browses that branch's menu, and orders for delivery or pickup.
- Orders go into the same `Order` table with a new `source = STOREFRONT` value, so they appear on the kitchen display and in reports without extra work, and the order fee is easy to count.

**Phase 6: multi-branch extras (as needed)**
- Stock transfers between branches (`TRANSFER_OUT` and `TRANSFER_IN` as a pair), and central-kitchen prep sent out to branches.
- Org-level purchase orders delivered to several branches.

## Build progress (branch `saas/phase-1`)

All six phases are written, and the code type-checks, lints, builds and passes its unit tests (128). **Nothing has been run against a database yet.** The whole change is one migration, `prisma/migrations/20261210090000_organizations_branches`, generated from the `master` schema.

### Phase 1: tenant foundation

- **Schema:** new tables `Organization`, `Branch`, `Domain`, `UserBranch`, `BranchStock`. `organizationId` on every tenant table, `branchId` on branch records, unique keys scoped to the organization or branch. Existing data goes into organization `main` (id `org_main`) and branch `branch_main`; stock quantities and average costs are copied into `BranchStock` before the old columns are dropped; counters are re-keyed per branch.
- **Isolation:** `src/lib/prisma.ts` is the scoped client, built on the pure rewriter in `src/lib/tenant-scope.ts` (unit tested). The unscoped client lives in `prisma-root.ts`, and lint bans importing it outside the platform console, internal endpoints, `prisma/` scripts and tests. Raw `FOR UPDATE` locks filter by organization.
- **Request scope:** `src/lib/tenant.ts` maps the host to an organization (subdomain, `*.localhost` in development, verified custom domain, optional `TENANT_FALLBACK_SLUG`). `runAsTenant()` sets the scope for scripts, jobs and tests.
- **Auth:** sign-in with mobile, email or username, looked up only in the current domain's organization. A session only works on its own organization's domains. Rate-limit keys include the organization.

### Phase 2: branches in the app

- **Branch switcher** in the sidebar (cookie `ck-branch`, limited to the user's branches; owners get all). Staff get branch checkboxes. Owners manage branches at `/branches`: a new branch starts with zero stock of every item; a branch with open orders, open shifts or pending transfers can't be closed, nor can the last open branch.
- **Scoped to the working branch:** POS, kitchen, tables, shifts, stock, counts, deliveries, purchase orders, the dashboard.
- **Branch filter with "All branches"** on reports (plus a branch comparison and a POS/online split), orders, expenses and the export. Expenses can belong to the whole restaurant (owners only).
- **Menu per branch:** `BranchMenuItem` hides a dish in a branch or overrides its price; specials can run in one branch or all of them.
- **Receipts** show the branch name, address and footer; order numbers read `DHN-1091` when there is more than one branch.
- **Audit log** records the branch of each entry.

### Phase 3: platform console and billing

- **Console** on `admin.clutchkitchenbd.com` (locally `admin.localhost:3000`), with its own `PlatformUser` table and session cookie. Create the first user with `npm run platform:user`.
- **Organizations:** create wizard (slug, plan, first branch, owner, starter categories), change plan, status and contact details, reset an owner's password, manage domains.
- **Invoices:** one per organization per month, numbered `INV-2026-11-SLUG`. Package price + extra branches + installation (first invoice) + online-order fee + manual adjustment. Preview before issuing; record payment (bKash, bank, cash) or void.
- **Prices** (package prices, extra-branch fee, installation fees, order-fee tiers, due and grace days) are edited in the console, not in code. An organization can have its own extra-branch fee.
- **Status follows the invoices:** unpaid past the due date (7 days) → `PAST_DUE`, a banner for the owner; past the grace period (14 days) → `SUSPENDED`. Paying brings it back to `ACTIVE`.
- **Read-only when suspended or cancelled:** every API write returns 402, reads and exports still work. Picking a branch and signing out are allowed.
- **Owners** see their package and invoices at `/billing`.

### Phase 4: domains and production

- **Custom domains** (owner page `/domains`, and in the console): up to 5 per organization. Verified by a CNAME to `tenants.clutchkitchenbd.com`, an A record to the server, or a TXT record `_clutchkitchen.<host>` (for Cloudflare's proxy). One can be the main address.
- **TLS:** Caddy's on-demand TLS asks `/api/internal/domain-check` before issuing a certificate, so only known hosts get one.
- **Deployment** (`deploy/`): Docker Compose with Caddy, the app (standalone build), Postgres, a jobs container (daily `pg_dump` backup and the daily billing call) and a one-off migrate service. Step-by-step setup in `deploy/README.md`.
- **Endpoints:** `/api/internal/health`, `/api/internal/billing` (needs `CRON_SECRET`).

### Phase 5: online ordering (Standard and Premium)

- On a restaurant's domain, `/` shows the online menu when the plan allows it and the owner switched it on in Settings (delivery and/or pickup, delivery fee, minimum order, a notice). Otherwise it opens the staff sign-in.
- The guest picks a branch (branches can opt out), orders, and pays on delivery or pickup. Set meals are not offered online yet.
- Orders arrive on `/online-orders` (polls every 15 s and beeps). They stay off the kitchen display and the open-tab list until accepted. Rejecting voids the order and returns the stock.
- The guest follows the order at `/track/<token>`.
- Limits: 5 orders per phone and 15 per IP address per 15 minutes.

### Phase 6: stock transfers

- `/inventory/transfers`: send stock from the working branch to another branch. It leaves at once at the sender's average cost (`TRANSFER_OUT`).
- The receiving branch enters what actually arrived. The full amount comes in at the sender's cost (`TRANSFER_IN`) and any shortfall goes out again as waste, so it shows in that branch's waste report.
- The sender can cancel a transfer that hasn't been received; the stock comes back.
- The stock report and its export have a Transfers column.
- Not built: org-level purchase orders delivered to several branches.

### Decisions made while building

- `reorderLevel` and `parLevel` stay organization-wide on `InventoryItem`.
- `Domain` rows are only for custom domains; subdomains resolve by slug.
- `organizationId` defaults to `''` in the schema only so creates type-check without it. The scoped client always sets the real value, and `''` fails the foreign key.
- A cashier has one open shift at a time across all branches.
- **The online-order fee is graduated, like tax bands:** the first 500 orders at ৳10, orders 501–1,500 at ৳8, the rest at ৳7. 600 orders cost 500 × 10 + 100 × 8 = ৳5,800. (The alternative, charging every order at the rate of the band the total falls in, makes 501 orders cheaper than 500.) **To confirm.**
- Billing months follow Dhaka time.
- A manual suspension in the console is lifted by the next billing run if nothing is overdue. To keep an account shut, set it to `CANCELLED`.

### Before release

1. **Migration contents:** existing data becomes organization `main` (plan Basic, status Active; change the plan in the console afterwards) with branch `branch_main`. Every new required column is filled before it becomes `NOT NULL`. Expenses, audit entries, supplier payments and loyalty entries go to the main branch; existing specials keep running in all branches.
2. **Apply it to a copy of production data** on a local or staging database, never the live Supabase database, and compare stock quantity and value per item before and after.
3. **Isolation test suite** against that database: two organizations, every API route called with the other organization's IDs; every call must fail.
4. **Seed check:** run `npm run db:seed` on that database (it wipes it). It creates `main` with a second branch (Uptown) and online ordering on, `other`, platform prices and the console sign-in `admin@clutchkitchenbd.com`.
5. **Fix the test runner:** vitest 5.1.2 with vite 8.4.0 fails on every file (this was broken before this branch). Tests currently run through a temporary shim.
6. **Deploy settings:** remove `NEXTAUTH_URL`; set `AUTH_TRUST_HOST=true`, `ROOT_DOMAIN`, `TENANT_FALLBACK_SLUG=main`, `CUSTOM_DOMAIN_TARGET`, `SERVER_IPS` and `CRON_SECRET` (see `.env.example` and `deploy/.env.example`).

### Known gaps

- **Branch access on single records:** lists are filtered to the user's branches, but opening a record by ID (an order, a void) does not yet check that a non-owner may use that record's branch. Organization isolation does apply.
- Not built: impersonating an organization from the console, and per-organization data export.
- Console actions are logged to the server log only, not to an audit table.
- The login and storefront rate limits are kept in memory, so they only hold with one app instance.

## 9. Risks

| Risk | Mitigation |
|---|---|
| A missed filter leaks another restaurant's data | `getDb()` extension, lint ban on raw `prisma`, isolation test suite, RLS later |
| The stock migration gets quantities wrong | Run the migration on a copy of production data and compare stock value per item before and after |
| Slower queries as data grows | Put `organizationId` (and `branchId`) first in composite indexes |
| One noisy organization slows the others | Rate-limit per organization; offer a paid separate database to large chains later |
| An existing standalone installation has to move in | Write an import script: dump the old DB, then import it as a new organization in the shared DB, giving every row the new organization ID |

## 10. Decisions

Settled:
1. **Branch pricing:** ৳১,৫০০ / ৩,০০০ / ৬,০০০ cover one branch.
2. **Main domain:** `clutchkitchenbd.com`. Restaurants get `{slug}.clutchkitchenbd.com` and can add their own domain.
3. **Hosting:** our own VPS, with Caddy for automatic TLS.
4. **Custom domains:** included in every package.
5. **Staff login:** mobile, email or username, each unique within the restaurant.

Still open:
1. **Monthly fee for each extra branch.** For example, a flat ৳১,০০০ per branch, or 50% of the package price. It is set in the platform console (currently ৳০), so no code change is needed.
2. **Installation fee for extra branches.** Is it charged again for each new branch? Also a console setting (currently ৳০).
3. **How the online-order fee bands apply:** graduated (as built) or every order at one rate. See "Decisions made while building".
