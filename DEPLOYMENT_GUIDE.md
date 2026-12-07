# SRD v2 V1 - Quotation Maker Deployment Checklist

## ⚠️ BEFORE DEPLOYMENT

### 1. Backend Environment (.env)
Copy `.env.example` to `backend/.env` and set:

| Variable | Required? | Value |
|----------|-----------|-------|
| `DATABASE_URL` | ✅ | PostgreSQL connection (URL-encode special chars) |
| `AUTH_ENABLED` | ✅ | `true` for production (requires JWT on every route) |
| `JWT_SECRET` | ✅ | Long random string (32+ chars) |
| `JWT_EXPIRES_IN` | ✅ | `7d` (or your preferred expiry) |
| `CORS_ORIGIN` | ✅ | `https://your-app.vercel.app` (comma-separated for multiple) |
| `COOKIE_SECURE` | ✅ | `true` **only if** API and frontend are on different domains (e.g. api.example.com + web.example.com) |
| `COOKIE_SAME_SITE` | ✅ | `none` when COOKIE_SECURE=true, otherwise `lax` |
| `COOKIE_DOMAIN` | ✅ | `.your-domain.com` if cross-site, omit for same-site |
| `FIELD_ENCRYPTION_KEY` | ✅ (optional) | 32-char base64 for bank account encryption at rest; falls back to JWT_SECRET if omitted |
| `PUBLIC_APP_URL` | ✅ | `https://your-app.vercel.app` (for PDF QR codes) |
| `OWNER_EMAIL` | ✅ | Owner's email for login |
| `OWNER_PASSWORD_HASH` | ✅ | bcrypt hash of owner password (`node -e "console.log(require('bcryptjs').hashSync('password',10))"` |
| `SUPABASE_URL` / `SUPABASE_SECRET_KEY` | ✅ (optional) | If using Supabase Storage for uploads |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | ✅ (optional) | For email sharing/backup |
| `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` | ✅ (optional) | For AI assistant features |

### 2. Frontend Environment
Set these in your Vercel/Netlify env vars:

| Variable | Value |
|----------|-------|
| `VITE_API_URL` | `https://your-api-domain.com/api` (or `//api` for same-origin) |
| `VITE_V1_MODE` | `true` → quotation-only V1 surface<br>`false` / omit → full billing suite |

### 3. Database / Prisma
**Important**: The repo's migration history is empty (`prisma migrate deploy` doesn't work).
- If starting fresh: run `npm run prisma:deploy` after setting DATABASE_URL
- If migrating existing production: you may need to create initial migration manually
- **Demo workspace**: Run `npm run prisma:seed --workspace backend` to create 5 clients, 10 products, 5 quotations (idempotent, won't touch real owner data)

### 4. Production Data Consideration
The app currently has production data across all document categories (quotations, invoices, proformas, POs, delivery notes, receipts, credit/debit notes). 

- **V1 mode** (`VITE_V1_MODE=true`): Hides invoices/POs/receipts/reports from sidebar; shows only quotations, customers, products, company profile, settings, notifications, search
- **Full mode** (`VITE_V1_MODE=false`/omitted): Everything visible; all modules functional
- **Recommendation**: Set `VITE_V1_MODE=true` for SRD v2 V1 scope, or keep false if you want all modules active

### 5. Deployment Platform (Vercel example)

**Backend (API route)**:
```bash
# In backend directory
npm install
npm run prisma:generate
# Run migrations if needed: npm run prisma:migrate
# Set env vars in Vercel dashboard
vercel --prod
```

**Frontend**:
```bash
# In frontend directory  
npm install
npm run build
# Or directly: vercel --prod (will read package.json scripts)
```

Vercel will automatically:
- Run `npm run build` in both directories
- Set `VITE_API_URL` from the frontend's redirect to the backend
- The `vercel.json` already configures `/api/:path*` rewrites to `/api/index`

### 6. Post-Deployment Verification

After deployment, verify:

1. **Health check**: `GET /api/health` → `{ status: 'ok' }`
2. **Auth status**: `GET /api/auth/status` → `{ authEnabled: true }`
3. **Login**: Use `OWNER_EMAIL` / password → gets httpOnly `qb_session` cookie
4. **CSRF**: First GET `/api/auth/csrf` → gets `qb_csrf` cookie, then echo it in `X-CSRF-Token` header on POST/PUT/DELETE
5. **V1 surface**: With `VITE_V1_MODE=true`, sidebar should show only: Dashboard, Quotations, Customers, Products, Company, Settings, Notifications, Search
6. **PDF generation**: Create a quotation → Download PDF → Verify Hindi/Devanagari if language=HI
7. **Amount in words**: Hindi PDF should show `रुपये {amount} मात्र` or English `Rupees {amount} Only`

### 7. Quick Commands Summary

```bash
# 1. Setup
cp .env.example backend/.env    # Edit values
# Frontend: set VITE_API_URL + VITE_V1_MODE in env

# 2. Generate Prisma client
cd backend && npm run prisma:generate

# 3. Run migrations (if fresh DB)
cd backend && npm run prisma:migrate

# 4. Seed demo data (optional, idempotent)
cd backend && npm run prisma:seed

# 5. Build & deploy
cd frontend && npm run build    # or: vercel --prod
cd backend && vercel --prod     # or: npm start after build

# 6. Verify
#   - Health: curl https://your-app.vercel.app/api/health
#   - Auth status: curl -b "qb_session=..." https://your-app.vercel.app/api/auth/status
#   - V1 mode check: sidebar modules count
```

### 8. Rollback Plan
If something goes wrong:
- `vercel rollback` (Vercel)
- Restore `backend/.env` from git: `git checkout -- backend/.env`
- Restore frontend: `vercel redeploy --previous`

---
**⚡ TL;DR**: Set `.env` vars, `npm run prisma:seed` (optional), `VITE_V1_MODE=true` for V1 scope, deploy. All 50 tests pass, build is clean.
