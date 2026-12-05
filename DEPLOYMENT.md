# Deployment guide

Two supported setups, same app code:

| Mode | Database | Uploaded files | Best for |
|---|---|---|---|
| **Local** (`docker-compose.yml`) | PostgreSQL container + `pgdata` volume | `uploads` volume | One machine, fully offline |
| **Supabase** (`docker-compose.supabase.yml`) | Supabase Postgres (session pooler) | Supabase Storage bucket | Home PC + access from other laptops/phones, off-site data copy |

Both modes run the same three things: the Express API, the built React app behind nginx (which proxies `/api/*` and `/uploads/*` so the browser sees one origin), and the API applies Prisma migrations on boot.

## 1. Prerequisites

- Docker Engine 24+ / Docker Desktop (Compose v2)
- A generated bcrypt hash of the owner password

```bash
node -e "console.log(require('./backend/node_modules/bcryptjs').hashSync('YOUR-PASSWORD', 10))"
```

---

## 2. Local mode (bundled PostgreSQL)

Create `.env` next to `docker-compose.yml`:

```env
POSTGRES_PASSWORD=<strong db password>
JWT_SECRET=<long random string>
OWNER_EMAIL=owner@yourbusiness.com
OWNER_PASSWORD_HASH=<hash from step 1>   # escape $ as $$ in compose .env files
APP_PORT=8080
CORS_ORIGIN=http://localhost:8080

# Optional: email quotation PDFs (can also be set in the app under Settings)
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM="Your Business <quotes@yourbusiness.com>"

# Public origin used in PDF QR codes and email links
PUBLIC_APP_URL=http://localhost:8080
```

Start:

```bash
docker compose up -d --build
```

- App: `http://localhost:8080`
- Health: `http://localhost:8080/api/health` → `{"status":"ok","database":"connected","storage":"local-disk"}`

Business data lives in the `pgdata` volume; files in `uploads`. Back up with **Backup & Restore → Download backup**, or:

```bash
docker compose exec db pg_dump -U bill quotation_db > backup.sql
```

---

## 3. Supabase mode (cloud DB + shared uploads)

This is the multi-laptop setup: the database **and** the uploads live in Supabase, so any machine that opens the app sees the same customers, documents, logos and bills.

### 3.1 Create the project and bucket

1. [supabase.com](https://supabase.com) → **New project**.
2. Region: **Singapore** or **Tokyo** (both are low-latency from India).
3. Save the database password somewhere safe.
4. **Storage → New bucket** → name `uploads` → **Private** (do not enable public access).
   No RLS policies are needed: the backend uses the secret key, which has service-role access.

### 3.2 Copy the connection string (important)

**Project Settings → Database → Connection string → Session pooler** (IPv4, port `5432`):

```
postgresql://postgres.<project-ref>:<PASSWORD>@aws-<index>-<region>.pooler.supabase.com:5432/postgres?sslmode=require
```

- Copy the string **exactly** from the dashboard — both the `aws-<index>` number and the region are
  project-specific (`aws-1-ap-northeast-1` for a Tokyo project, `aws-0-ap-south-1` for Mumbai, …).
  Guessing the host returns `FATAL: (ENOTFOUND) tenant/user postgres.<ref> not found`, which looks
  like a wrong password but means a wrong pooler host.
- Use the **session pooler**, not the direct `db.<ref>.supabase.co` host — the direct host is IPv6-only on the free plan and fails on most home networks (`ENOTFOUND`).
- URL-encode special characters in the password (`@` → `%40`, `#` → `%23`, `/` → `%2F`).
- If you prefer the transaction pooler (`:6543`), append `?pgbouncer=true&connection_limit=1` and add `directUrl` to `prisma/schema.prisma`; the session pooler is simpler and fine for a single-owner app.

### 3.3 Secret key

**Project Settings → API → secret key** — new projects show `sb_secret_...`; older projects show a
`service_role` JWT. Either works:

- put it in `SUPABASE_SECRET_KEY` (new keys) or `SUPABASE_SERVICE_ROLE_KEY` (legacy JWT),
- only in `.env` on the machine running the backend,
- never in the frontend, a public repo, or a screenshot.
- if a key was ever pasted into a chat or ticket, rotate it (**Project Settings → API → Rotate**) and update `.env`.

### 3.4 Root `.env`

```env
# ── Supabase database ──
DATABASE_URL=postgresql://postgres.<ref>:<encoded-password>@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require

# ── App ──
JWT_SECRET=<long random string>
OWNER_EMAIL=owner@yourbusiness.com
OWNER_PASSWORD_HASH=$$2a$$10$$...   # $$ escaping only for the compose .env
APP_PORT=8080
CORS_ORIGIN=http://localhost:8080,https://your-pc.tailnet-name.ts.net

# ── Shared uploads (Supabase Storage) ──
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...   # or SUPABASE_SERVICE_ROLE_KEY=<legacy JWT>
SUPABASE_STORAGE_BUCKET=uploads

# ── Optional AI ──
AI_API_KEY=
AI_BASE_URL=
AI_MODEL=

# ── Optional email delivery (Settings values win) ──
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM=

# Public URL of the app, used in PDF QR codes and email links
PUBLIC_APP_URL=https://your-pc.tailnet-name.ts.net
```

`POSTGRES_PASSWORD` is **not** needed in this mode — there is no local database container.

### 3.5 Start and verify

Stop any running local stack first (the port would clash; volumes are kept):

```bash
docker compose down
```

Then:

```bash
docker compose -f docker-compose.supabase.yml up -d --build
```

`docker-compose.supabase.yml` is a standalone stack (API + nginx frontend only); the normal `docker-compose.yml` with the bundled `db` service is untouched.

Checks:

1. `http://localhost:8080/api/health` → `{"status":"ok","database":"connected","storage":"supabase:uploads"}`.
2. Log in → **Company Profile** → upload a logo → it appears immediately.
3. `docker compose -f docker-compose.supabase.yml restart` → the logo is still there (it came back from the bucket, not a local volume).
4. In Supabase → **Storage → uploads**, the file is listed.
5. The API applies migrations automatically on boot; the first start creates all tables in Supabase.

### 3.6 Migrating existing local data (optional)

If you already used local mode and want to keep the data:

```powershell
# 1. Dump the local database (schema + data)
docker compose exec -T db pg_dump -U bill -d quotation_db --no-owner --no-acl > local-backup.sql

# 2. Restore into the empty Supabase project
docker run --rm -i postgres:18-alpine psql "<SESSION_POOLER_URL>" -f - < local-backup.sql

# 3. Copy uploads into the bucket (run from the repo root, PowerShell)
$env:SB_URL = "https://<ref>.supabase.co"
$env:SB_KEY = "<secret-key or service_role JWT>"
Get-ChildItem backend\uploads -File | ForEach-Object {
  curl.exe -sS -X POST "$env:SB_URL/storage/v1/object/uploads/$($_.Name)" `
    -H "Authorization: Bearer $env:SB_KEY" `
    -H "x-upsert: true" `
    --data-binary "@$($_.FullName)"
}
```

Restore into a **fresh** Supabase project (no tables yet), otherwise drop the existing tables first. The dump includes `_prisma_migrations`, so the boot-time `prisma migrate deploy` is a no-op afterwards.

### 3.7 Free-plan housekeeping

| Limit | What to do |
|---|---|
| **Project pauses after ~7 days of inactivity** | Normal daily use prevents it. For a quiet week, add a free UptimeRobot HTTP monitor on `https://<app>/api/health` every 5–10 minutes — the endpoint runs `SELECT 1`, which counts as database activity. If paused: Supabase dashboard → **Restore project**. |
| **500 MB database** | Fine for years of invoices; check **Database → Usage** occasionally. |
| **1 GB storage** | Logos/signatures are tiny; bills are the only growth. Old bills can be deleted from the expense screen (the file is removed from the bucket too). |
| **No automated backups** | Run the script in section 6 nightly. |
| **Egress 5 GB/month** | Only PDFs/images you open count; typical use stays far below. |

---

## 4. Access from another laptop or phone (Tailscale)

The app itself has no domain or TLS; Tailscale gives you a stable HTTPS URL without opening router ports.

1. Install Tailscale on the always-on PC and sign in (`winget install tailscale.tailscale` on Windows).
2. Admin console → **DNS** → enable **HTTPS certificates** (needed for `*.ts.net`).
3. **Private access (recommended for your own devices)** — both laptops join the same tailnet:

   ```bash
   tailscale serve --bg 8080
   ```

   It prints something like `https://your-pc.tailnet-name.ts.net`.

4. **Public access (anyone with the link)** — enable Funnel for the node in the admin console (Access controls → node attributes), then:

   ```bash
   tailscale funnel --bg 8080
   ```

5. Optional: CORS. nginx already proxies `/api` and `/uploads` from the same origin, so the app works
   through the Tailscale URL without any change. Only if you point a separate frontend dev server at the
   API do you need to add the URL:

   ```env
   CORS_ORIGIN=http://localhost:8080,https://your-pc.tailnet-name.ts.net
   ```

6. Open the URL from a phone on mobile data (not Wi-Fi) to prove it works from outside.

Notes:

- `tailscale serve status` shows the current mapping; `tailscale funnel reset` / `tailscale serve reset` stops it.
- Funnel exposes the app to the public internet: keep `AUTH_ENABLED=true`, use a strong password, and prefer Serve if only your own devices need access.
- Keep the PC awake: Windows **Power & sleep → Sleep: Never**, and disable "turn off hard disk". A powered-off PC means the app is down.
- `APP_PORT` (8080) is what Tailscale points at; nginx serves both the UI and the API on that single port.

### 4.1 Current installation (this PC)

| Item | Value |
|---|---|
| Tailnet | `tail67bd72.ts.net` |
| Host machine | `laptop-03bmafvm` |
| Private URL | `https://laptop-03bmafvm.tail67bd72.ts.net/` |
| Tailscale IP | `100.73.108.63` |
| Serve mapping | `https = 443 → http://127.0.0.1:8080` (tailnet only, not public) |

Command used once, survives reboots (Serve config is persistent):

```powershell
tailscale serve --bg 8080
```

To make a **new phone or laptop** work: install Tailscale there, sign in with the **same account**
(`navneetkumarjha088@gmail.com`), then open the private URL. No port forwarding, no router changes.

To stop sharing: `tailscale serve reset`. To make it public later: `tailscale funnel --bg 8080` (only after
reviewing the security notes above).

### 4.2 Surviving a reboot

- **Docker Desktop auto-start is enabled** (`settings-store.json` → `AutoStart: true`), and both containers use
  `restart: unless-stopped`, so after a Windows sign-in the app comes back on its own.
- Windows only starts Docker Desktop after **someone signs in**. For a truly unattended PC, enable automatic
  sign-in (`netplwiz` → clear "Users must enter a user name and password") and disable sleep.
- Verify after a reboot: `docker compose -f docker-compose.supabase.yml ps` and
  `Invoke-RestMethod http://localhost:8080/api/health`.
- `tailscale serve` settings persist across reboots; `tailscale serve status` confirms `443 → 127.0.0.1:8080`.

---

## 5. Second laptop

**Option A — browser only (recommended).** Open the Tailscale URL or `http://<host-ip>:8080` and log in. Nothing to install; all data and files come from Supabase. This is the simplest way to work from a second laptop.

Find the host IP with `ipconfig` (the Wi-Fi/Ethernet adapter that has your router's gateway). If the
phone cannot open the page on the same Wi-Fi, allow inbound port 8080 once, from an **Administrator**
PowerShell:

```powershell
New-NetFirewallRule -DisplayName "Quotation app 8080" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow
```

**Option B — run the full stack on the second laptop too.** Useful when the host PC is off but you still want the app locally:

1. Copy the project folder (or `git clone` if you keep a repo).
2. Copy the **same** `.env` (it must point at the same Supabase `DATABASE_URL`, `SUPABASE_URL` and keys).
3. Run:

   ```bash
   docker compose -f docker-compose.supabase.yml up -d --build
   ```

4. Open `http://localhost:8080`.

Because the database and the bucket are shared, both laptops show identical data. Keep these rules in mind:

- Do **not** run the local-database `docker-compose.yml` on laptop 2 and expect the same data — that uses its own Postgres volume.
- If `JWT_SECRET` is identical, sessions issued by one instance are accepted by the other; keep it the same across machines.
- Only one machine needs Tailscale/Funnel; the other can simply use its local port.
- Never run two different tunnel frontends pointing at different backends for the same public hostname.

---

## 6. Nightly database backup

Supabase's free plan has no automated backups. `scripts/backup-db.ps1` reads `DATABASE_URL` from `.env`, dumps the database through a throwaway Postgres container, and keeps the newest 14 files:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\backup-db.ps1
```

Schedule it daily with **Task Scheduler** (Create Basic Task → Daily → Start a program):

```
Program:   powershell.exe
Arguments: -ExecutionPolicy Bypass -File "C:\path\to\quotation-management\scripts\backup-db.ps1"
```

**Already set up on this PC** as task `QuotationApp-DailyBackup` — daily at 22:00, runs on demand too:

```powershell
Start-ScheduledTask -TaskName 'QuotationApp-DailyBackup'
Get-ScheduledTaskInfo -TaskName 'QuotationApp-DailyBackup' | Select-Object LastTaskResult, NextRunTime
```

`LastTaskResult` must be `0`. Remove it with `Unregister-ScheduledTask -TaskName 'QuotationApp-DailyBackup' -Confirm:$false`.

Backups land in `backups\backup-YYYY-MM-DD-HHmm.sql`. Copy that folder to Google Drive / OneDrive / an external disk for real safety. Uploaded files are already in Supabase Storage; for a complete copy, also export the app's JSON snapshot from **Backup & Restore**.

---

## 7. Vercel (fully cloud, no PC needed)

This mode removes the laptop from the critical path: the React SPA is served by Vercel's CDN and the
Express API runs as one serverless function. Database and uploads stay in Supabase, so nothing runs on
your PC.

### 7.1 How the repo is wired for Vercel

| File | Purpose |
|---|---|
| `api/index.ts` | Vercel entry point; re-exports the handler from `backend/src/serverless.ts`. |
| `backend/src/serverless.ts` | Mounts the whole Express app on one function (lazy import, Vercel body-parser aware). |
| `vercel.json` | Build command, static output dir, rewrites (`/api/*`, `/uploads/*`, SPA fallback), Tokyo region, font inclusion. |
| `backend/prisma/schema.prisma` | `rhel-openssl-3.0.x` binary target so Prisma works on Vercel's Amazon Linux runtime. |
| `.vercelignore` | Keeps `.env`, `backups/`, `uploads/` and build output out of the upload. |

### 7.2 Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Value |
|---|---|
| `DATABASE_URL` | **Transaction pooler** URL: same as `.env` but port `6543` and `?pgbouncer=true&connection_limit=1&sslmode=require` |
| `JWT_SECRET` | same as `.env` |
| `AUTH_ENABLED` | `true` (mandatory — the URL is public) |
| `OWNER_EMAIL`, `OWNER_PASSWORD_HASH` | bootstrap credentials (the DB `AppSettings` values win once set) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | same as `.env` |
| `SUPABASE_STORAGE_BUCKET` | `uploads` |
| `MAX_UPLOAD_MB` | `4` — Vercel caps the request body at 4.5 MB |
| `CORS_ORIGIN` | `https://<project>.vercel.app` |
| `PUBLIC_APP_URL` | `https://<project>.vercel.app` — used in PDF QR codes and email links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional; settings saved in the app override these |

Do **not** run `prisma migrate deploy` from Vercel: migrations need the session/direct connection. Apply
them from the PC (`docker compose exec backend npx prisma migrate deploy`) or with `prisma migrate deploy`
against the session-pooler URL.

### 7.3 Deploy

```bash
npx vercel login            # one-time, opens the browser
npx vercel link --yes       # creates/links the project
npx vercel --prod           # builds and deploys
```

The CLI prints the deployment URL. Every later deploy is just `npx vercel --prod`.

### 7.4 Limits to know (Hobby plan)

- **Request/response body ≤ 4.5 MB.** Logo/signature/bill uploads above that fail; `MAX_UPLOAD_MB=4` makes
  the app reject them with a clear message. Excel exports and PDFs are far below the limit.
- Hobby is **non-commercial** by Vercel's terms. For a business, use Pro (or keep running the Docker build on
  a host you control).
- Cold start after idle is ~1–2 s; there is no "sleep for 15 minutes" like Render's free tier.
- No `pg_dump` on Vercel. Keep `scripts/backup-db.ps1` running on any PC (Task Scheduler), or move it to a
  GitHub Action with the same script.
- Serverless functions have no local disk: never unset `SUPABASE_URL`/`SUPABASE_SECRET_KEY` here, or uploads
  fall back to a read-only filesystem.

---

## 8. Updating

```bash
# Supabase mode
docker compose -f docker-compose.supabase.yml up -d --build

# Local mode
docker compose up -d --build

# Vercel
npx vercel --prod
```

Migrations run automatically on backend start (Docker). On Vercel they do **not** run — apply them from
the PC against the session-pooler URL before deploying.

Frontend `index.html`/`sw.js` are served no-cache, but after a deploy do a hard refresh (Ctrl+Shift+R) or unregister the service worker if the old PWA shell lingers.

---

## 9. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `P1001: Can't reach database server` or `ENOTFOUND db.<ref>.supabase.co` | You copied the direct connection string. Use the **session pooler** host (`...pooler.supabase.com:5432`), and keep `?sslmode=require`. |
| `prepared statement "s0" already exists` | Transaction pooler without `?pgbouncer=true&connection_limit=1`. Switch to the session pooler or add those parameters. |
| `Tenant or user not found`, `password authentication failed` | Username must be `postgres.<project-ref>` (pooler), not plain `postgres`; re-check the URL-encoded password. |
| `/api/health` says `degraded` | The DB URL or password is wrong, or the project is paused. Supabase dashboard → Restore. |
| Health shows `storage:"local-disk"` but you expected Supabase | `SUPABASE_URL` / `SUPABASE_SECRET_KEY` are empty or not passed to the container. `docker compose ... config` to inspect, then `up -d`. |
| Images/PDFs 404 after upload | Wrong bucket name (`SUPABASE_STORAGE_BUCKET`), or the secret key belongs to another project. Check `docker compose -f docker-compose.supabase.yml logs backend`. |
| Logo loads then breaks after redeploy | Supabase Storage was not configured, so the file lived in the container volume. Configure the bucket, re-upload, and recreate the stack. |
| Uploaded images return 401 in the browser | Stale cached frontend. Hard refresh; the frontend now appends the auth token to `/uploads` URLs. |
| `docker compose` complains `DATABASE_URL` is missing | You are using `docker-compose.supabase.yml` without the Supabase `.env`. Use `docker-compose.yml` for local mode. |
| Second laptop shows different/empty data | It is running local mode or has a different `.env`. Point both at the same Supabase `DATABASE_URL` + bucket. |
| Project paused after a week | Restore in the Supabase dashboard and add the UptimeRobot monitor (section 3.7). |
| `Email is not configured yet` when sending | Add SMTP host/user/password in **Settings → Email delivery**, save, then **Send test**. Check that the API host allows outbound port 587/465. |
| PDF QR opens `localhost:5173` | `PUBLIC_APP_URL` is unset. Set it to the public frontend origin and restart the API. |

---

## Verification status

**Verified**: built and run end-to-end with Docker Desktop on Windows (WSL2 backend) — images build, migrations apply on boot, login works through nginx, and the full UI loads with zero console errors.

Gotchas that came up during that first build (already fixed in the files, listed here in case you rebuild elsewhere):

- **PostgreSQL 18+ images** require the data volume mounted at `/var/lib/postgresql` (not `.../data`) — done in `docker-compose.yml`.
- **Prisma on Alpine** needs the musl engine: `schema.prisma` carries `binaryTargets = ["native", "linux-musl-openssl-3.0.x"]` and both Docker stages `apk add openssl`.
- **bcrypt hashes contain `$`** — in the compose `.env` escape them as `$$` (e.g. `OWNER_PASSWORD_HASH=$$2a$$10$$...`) or compose corrupts the hash during interpolation.
- **`index.html` is served `no-cache`** so a rebuilt image is picked up immediately instead of a stale cached shell.
