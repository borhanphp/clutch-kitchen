# Clutch Kitchen — Restaurant Management System

Next.js + TypeScript + PostgreSQL app for running a restaurant: point of sale, kitchen display, menu and recipe costing, inventory with deliveries and waste, expenses, staff roles and profit reporting.

## Features

**Service**
- **Point of sale**: category tabs and search, per-item notes, dine-in/takeaway/delivery with table numbers, percent or fixed discounts, tips, split payments (cash/card/mobile/other), cash tendered with change due, and printable 80mm receipts.
- **Orders**: full history filterable by number, date, status and staff. Order detail shows payments and food cost. Void/refund requires a reason and can optionally return ingredients to stock.
- **Kitchen display**: live tickets (New → Preparing → Ready → Served) that refresh every 5 seconds, with a timer that turns amber after 10 minutes and red after 20.

**Back of house**
- **Menu**: create, edit and delete categories and items. The recipe builder shows food cost, profit per portion and margin as you edit. Items that have been sold are archived rather than deleted, and can be restored.
- **Inventory**: stock value, low-stock filter, edit, adjustments (add/remove, stock count, waste with a reason) and a full movement history per item.
- **Deliveries**: receive multi-line deliveries from suppliers. Unit costs update by weighted average.
- **Suppliers**: contact details, linked stock items and delivery history.

**Money**
- **Expenses**: create, edit and delete with confirmation; filter by category, date or note; paginated, with totals by category.
- **Reports**: today, yesterday, this week, this month, last 30 days or a custom range (up to 366 days), all computed in the restaurant's time zone. Covers net sales, COGS, gross margin, expenses, waste and net profit, plus breakdowns by payment method, category, staff and order type, item margins, and CSV export.

**Admin**
- **Staff**: owners, managers and cashiers. Managers can only manage cashiers, and at least one active owner must always remain. Supports deactivation and password resets.
- **Audit log**: price changes, voids, discounts, stock adjustments, staff changes and settings changes.
- **Settings**: restaurant name and address, currency, number format, time zone, tax rate, receipt footer, and whether sales are allowed when recorded stock runs out.
- **My account**: change your own name and password.

## Roles

| Capability | Owner | Manager | Cashier |
|---|:-:|:-:|:-:|
| POS, orders, kitchen display | ✓ | ✓ | ✓ |
| Void / refund orders | ✓ | ✓ | |
| Menu, inventory, deliveries, suppliers (edit) | ✓ | ✓ | view only |
| Expenses, full reports with profit | ✓ | ✓ | today's sales only |
| Staff | all roles | cashiers only | |
| Settings, audit log | ✓ | | |

Role changes and deactivations take effect on the user's next request.

## Profit math

- **Net sales** = item subtotal − discounts. Excludes tax and tips. Voided orders are excluded.
- **COGS** = recipe quantity × ingredient unit cost at the time of sale (falls back to the item's fallback cost).
- **Gross profit** = net sales − COGS.
- **Net profit** = gross profit − expenses − waste.
- Deliveries are stock (an asset), not expenses. Their cost reaches the P&L through COGS or waste.

## Stack

- Next.js 15 (App Router), Tailwind CSS 4, Geist, lucide-react
- Prisma + PostgreSQL
- Auth.js (NextAuth) credentials with JWT sessions, re-validated against the database on each request
- Recharts, `@date-fns/tz`, Zod, Vitest

## Setup

```bash
cp .env.example .env           # set DATABASE_URL (+ DIRECT_URL on Supabase) and NEXTAUTH_SECRET
docker compose up -d           # optional: local Postgres
npm install
npm run db:migrate             # or `npm run db:deploy` in production
npm run db:seed                # demo data — WIPES ALL TABLES
npm run dev
```

The seed refuses to run when `NODE_ENV=production` unless `ALLOW_DESTRUCTIVE_SEED=true` is set.

### Using Supabase

The app uses Supabase as its PostgreSQL database through Prisma (Supabase Auth and Storage are not used).

1. Create a project at [supabase.com](https://supabase.com) and note the database password.
2. Open **Connect → ORMs → Prisma** and copy the two connection strings into `.env`:
   - `DATABASE_URL`: the **transaction pooler** (port `6543`), ending in `?pgbouncer=true&connection_limit=5`. The app uses it.
   - `DIRECT_URL`: the **session pooler** (port `5432`). Migrations use it, because they cannot run through the transaction pooler.
3. Create the tables and, if you want demo data, seed them:
   ```bash
   npm run db:deploy
   npm run db:seed    # optional, WIPES ALL TABLES
   ```

Use the pooler hosts (`*.pooler.supabase.com`), not the direct `db.<ref>.supabase.co` host: the direct host is IPv6-only unless you buy the IPv4 add-on. Prisma talks to the database as the `postgres` role, so Supabase row-level security does not apply. Keep the connection strings server-side.

### Demo accounts (development only)

Password for all: `password123`. The login page shows quick-fill buttons only in development.

| Role | Email |
|---|---|
| Owner | owner@restaurant.com |
| Manager | manager@restaurant.com |
| Cashier | cashier@restaurant.com |

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Generate the Prisma client and build for production |
| `npm test` | Unit tests (pricing, payments, permissions, time-zone ranges, CSV) |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run db:migrate` | Create and apply migrations (development) |
| `npm run db:deploy` | Apply migrations (production) |
| `npm run db:seed` | Reseed demo data |

## Production notes

- Login rate limiting (5 failed attempts per email, 15-minute lockout) is in-memory, so it only applies per server instance. Use a shared store such as Redis if you run several instances.
- Sessions last 12 hours.
