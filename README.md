# Office Secret Santa Christmas Mystery

An interactive, festive Christmas mystery / treasure-hunt web application for 8 office colleagues, culminating in a private final cinematic reveal for the Senior QA recipient.

## Architecture

- **Frontend (`frontend/`)**: React + Vite + TypeScript (deployed separately to **Cloudflare Pages**).
- **Backend (`backend/`)**: Python + FastAPI (deployed to **Render** or another Python hosting provider).
- **Database**: **MongoDB Atlas** (`campaigns`, `participants`, `email_logs`, `admin_auth`).
- **Email Delivery**: **Microsoft Graph `sendMail`** using delegated OAuth via **MSAL** (`Mail.Send` + `User.Read`).

## Routes

- `/` — Neutral Christmas mystery landing page.
- `/p/{token}` — Independent participant experience (each reveals one assigned letter).
- `/final/{token}` — Separate Senior QA final mystery reveal page.
- `/admin` — Protected organizer dashboard (participants, templates, previews, Outlook OAuth, sending, logs).
- `/api/auth/microsoft/callback` — Backend Microsoft OAuth redirect callback.

## Quick Local Setup

### 1. Generate Security Secrets & Admin Password Hash

From `E:\Personal\Office_delulu\backend`:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m app.cli generate-secrets
python -m app.cli hash-password
```

Put the generated values into your root `.env` file (see `.env.example` for all variable names). Remove any plaintext `PASSWORD` entry from `.env` — Outlook uses Microsoft OAuth, never password SMTP.

### 2. Run Backend (Windows PowerShell)

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 3. Run Frontend (Windows PowerShell)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` (and `http://localhost:5173/admin` for the dashboard).

## Running Automated Tests

```powershell
# Backend tests (uses mongomock + mocked Microsoft Graph)
cd backend
.\.venv\Scripts\python.exe -m pytest

# Frontend tests & production build
cd ..\frontend
npm test
npm run build
```

## Documentation

- [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) — Complete project handoff (architecture, branches, final page flow, file map, env vars, run/test commands).
- [docs/SECRET_SANTA_FLOW.md](docs/SECRET_SANTA_FLOW.md) — Confirmed game flow and secrecy rules.
- [docs/OUTLOOK_SETUP.md](docs/OUTLOOK_SETUP.md) — Microsoft Entra app registration and Outlook connection steps.
- [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) — Managing participants, templates, test mode, and sending.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Deploying frontend to Cloudflare Pages and backend to Render.
