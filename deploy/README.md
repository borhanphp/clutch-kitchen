# Running Clutch Kitchen on a VPS

One server runs everything in Docker: **Caddy** (HTTPS for every domain) → the **app** → **Postgres**, plus a **jobs** container for nightly backups and billing.

```
browser ──► Caddy :443 ──► app :3000 ──► db :5432
                 │
                 └─ asks app/api/internal/domain-check before issuing a certificate for a custom domain
jobs: 02:30 pg_dump → deploy/backups · 06:00 POST /api/internal/billing
```

## 1. DNS (Cloudflare)

Move `clutchkitchenbd.com` to Cloudflare (the free plan is enough). Create these records, all **DNS only** (grey cloud), pointing at the VPS:

| Type | Name | Value |
|---|---|---|
| A | `clutchkitchenbd.com` | VPS IPv4 |
| A | `*` | VPS IPv4 |
| A | `tenants` | VPS IPv4 (the CNAME target restaurants use) |

Then create an API token: **My Profile → API Tokens → Create → Edit zone DNS**, limited to `clutchkitchenbd.com`. Caddy uses it to get the `*.clutchkitchenbd.com` wildcard certificate.

## 2. Server

Any Ubuntu VPS with 2 GB RAM or more. Install Docker, then:

```sh
# The server needs app/ and admin/ side by side (the admin image is built from ../../admin):
#   clutch/app    ← this repository
#   clutch/admin  ← the platform admin
mkdir clutch && cd clutch && git clone <app repo> app && git clone <admin repo> admin   # or copy the folders
cd app/deploy
cp .env.example .env     # fill in every replace-me (incl. ADMIN_SESSION_SECRET), SERVER_IPS and the Cloudflare token
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d db
docker compose -f docker-compose.prod.yml run --rm migrate                      # create / update the tables
docker compose -f docker-compose.prod.yml run --rm admin-tools npm run platform:user -- you@clutchkitchenbd.com "Your Name" 'a long password'
docker compose -f docker-compose.prod.yml up -d
```

Open `https://admin.clutchkitchenbd.com` (the admin app), sign in, and create the first organization. Its staff sign in at `https://app.clutchkitchenbd.com` straight away (one sign-in page for every restaurant; the account decides which restaurant). Its online ordering page, if its plan includes one, is at `https://<slug>.clutchkitchenbd.com`.

## 3. Updating

```sh
git pull && (cd ../../admin && git pull)
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml run --rm migrate
docker compose -f docker-compose.prod.yml up -d
```

Read new migrations before running them, and take a backup first (below).

## 4. Custom domains

Every package includes custom domains. The owner (Domains page) or we (admin → organization) add the domain; the owner then creates one DNS record at their registrar:

- a subdomain such as `pos.kacchighor.com`: **CNAME → `tenants.clutchkitchenbd.com`**
- the bare domain `kacchighor.com`: **A → the VPS IP** (set `SERVER_IPS` in `.env` so the check accepts it)
- behind Cloudflare's proxy: the **TXT** record shown on the Domains page

"Check DNS" marks it verified. On the first visit Caddy asks the app, gets a yes, and fetches a certificate. Unverified domains, and domains of cancelled accounts, never get one.

## 5. Backups

`jobs` writes `deploy/backups/clutch_<date>.dump` every night and keeps 14 days. **Copy them off the server** (set `BACKUP_UPLOAD_CMD`, or pull them with `rsync` from another machine). Restore:

```sh
docker compose -f docker-compose.prod.yml stop app
docker compose -f docker-compose.prod.yml exec -T db pg_restore -U clutch -d clutch --clean --if-exists < backups/clutch_2026-12-10_0230.dump
docker compose -f docker-compose.prod.yml start app
```

Test a restore on another machine once a month.

## 6. Billing

The jobs container calls the admin's `/api/internal/billing` daily. It issues last month's invoice once for every active, past-due or suspended organization, then:

- an invoice unpaid after its due date (7 days) makes the account **past due** (banner in the app);
- still unpaid after the grace period (14 days) makes it **suspended** (read-only);
- recording the payment in the admin sets it back to **active**.

Trial and cancelled accounts are never billed. Prices, the extra-branch fee and the order-fee bands are under **admin → Prices & billing**.

## 7. Monitoring

`GET /api/internal/health` returns 200 when the app can reach the database. Point an uptime monitor (UptimeRobot, Better Stack) at `https://clutchkitchenbd.com/api/internal/health`.
