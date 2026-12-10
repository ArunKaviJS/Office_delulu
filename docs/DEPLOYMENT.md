# Deployment Guide (Cloudflare Pages + Vercel Backend + MongoDB Atlas)

The frontend and backend are deployed separately:
- **Frontend**: Static React/Vite bundle on **Cloudflare Pages**.
- **Backend**: Python FastAPI serverless app on **Vercel** (or Render).
- **Database**: **MongoDB Atlas**.

## 1. MongoDB Atlas

1. Ensure your MongoDB Atlas cluster allows network access from Vercel/Render (for Vercel serverless dynamic IPs, configure Atlas Network Access `0.0.0.0/0` with strong database user credentials).
2. Keep your `MONGODB_URI` / `MONGO_URI` secret in the backend hosting dashboard only.

## 2. Backend Deployment on Vercel (Recommended)

Import your GitHub repository in **Vercel**:

- **Root Directory**: `backend`
- **Framework Preset**: Other (Vercel uses [`backend/vercel.json`](../backend/vercel.json) and [`backend/api/index.py`](../backend/api/index.py))
- **Install / Build**: Automatic from `backend/requirements.txt`

Set these **Environment Variables** in Vercel:

| Variable | Value / Notes |
|---|---|
| `ENVIRONMENT` | `production` |
| `MONGODB_URI` | Your MongoDB Atlas connection string |
| `MONGODB_DATABASE` | `office_secret_santa` |
| `FRONTEND_BASE_URL` | `https://<your-pages-domain>.pages.dev` (no trailing slash) |
| `BACKEND_BASE_URL` | `https://<your-vercel-backend>.vercel.app` (no trailing slash) |
| `CORS_ORIGINS` | `https://<your-pages-domain>.pages.dev` |
| `ADMIN_USERNAME` | Your chosen admin username (e.g. `admin`) |
| `ADMIN_PASSWORD_HASH` | Output from `python -m app.cli hash-password` |
| `ADMIN_SESSION_SECRET` | Random secret from `python -m app.cli generate-secrets` |
| `TOKEN_HASH_SECRET` | Random secret from `python -m app.cli generate-secrets` |
| `TOKEN_ENCRYPTION_KEY` | Fernet key from `python -m app.cli generate-secrets` |
| `COOKIE_SECURE` | `true` |
| `COOKIE_SAMESITE` | `none` (required because Cloudflare Pages and Vercel are cross-site HTTPS domains) |

*(Optional: If using automated Outlook OAuth instead of sending manually, also set `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_AUTHORITY`, and `MICROSOFT_REDIRECT_URI=https://<your-vercel-backend>.vercel.app/api/auth/microsoft/callback`.)*

*(Alternative backend host: Render Web Service with Root Directory `backend`, Build `pip install -r requirements.txt`, Start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, Health Check `/api/health`.)*

## 3. Frontend Deployment on Cloudflare Pages

Create a **Cloudflare Pages** project connected to the same GitHub repository (and select your target branch, e.g., `test-3-members` for live testing or `main` for the full 8-person event):

- **Root directory**: `frontend`
- **Build command**: `npm run build`
- **Build output directory**: `dist`

Set this **Build Environment Variable** in Cloudflare Pages:

| Variable | Value |
|---|---|
| `VITE_API_BASE_URL` | `https://<your-vercel-backend>.vercel.app` |

*(Do **not** put backend secrets, MongoDB URIs, or passwords into Cloudflare Pages environment variables.)*

SPA routing for `/p/{token}`, `/final/{token}`, and `/admin` is handled by `frontend/public/_redirects`.

## 4. Post-Deployment Verification

1. Visit `https://<your-vercel-backend>.vercel.app/api/health` and confirm `{"status":"ok","database":"connected"}`.
2. Open `https://<your-pages-domain>.pages.dev/admin` and sign in.
3. Create your campaign, add participants, click **Preview All Emails**, copy and send each email manually from your Outlook inbox (or connect Outlook OAuth), and click **Mark Sent** in `/admin`.
