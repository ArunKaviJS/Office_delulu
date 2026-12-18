# Office Secret Santa Christmas Mystery — Complete Project Handoff

Use this document to resume work in a new chat or deploy/maintain the project with full context.

---

## 1. Repository & Branch Structure

- **Remote**: `https://github.com/ArunKaviJS/Office_delulu.git`
- **Branches**:
  1. **`main`** — Production **8-member (`S, E, N, I, O, R, Q, A`)** experience forming **SENIORQA** physically in the office, plus the Senior QA final page.
  2. **`test-3-members`** — Live-testing branch using **3 members (`S, Q, A`)** + the Senior QA final page so the full flow can be verified end-to-end with 3 colleagues before running the 8-member `main` branch.

*(Both branches share the exact same architecture, MongoDB data model, manual Outlook workflow, and the 7-star restaurant Final Page.)*

---

## 2. Tech Stack & Hosting Architecture

- **Frontend (`frontend/`)**: React 18 + Vite + TypeScript -> deployed on **Cloudflare Pages** (`frontend/public/_redirects` handles SPA routes `/p/:token`, `/final/:token`, `/admin`).
- **Backend (`backend/`)**: Python 3.13 + FastAPI -> deployed on **Vercel** Serverless Python via `backend/vercel.json` and `backend/api/index.py` (or Render).
- **Database**: **MongoDB Atlas** (`pymongo`, accepting either `MONGODB_URI` or `MONGO_URI`).
- **Email Workflow**:
  - **Chosen workflow**: **Manual sending by the organizer** from Outlook (`outlook.live.com`) using the Admin dashboard's **Preview All Emails** modal (**Subject**, **Link**, **Copy Email Text** buttons) and **Mark Sent** / **Mark Final Sent** tracking buttons.
  - *(Optional automated Microsoft Graph `sendMail` + MSAL OAuth code is also implemented in `outlook_oauth.py` and `graph_mail.py` if `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` are ever added later.)*

---

## 3. Confirmed Game Flow & Current Final Experience

1. **Admin Setup (`/admin`)**:
   - Protected by `ADMIN_USERNAME` + `ADMIN_PASSWORD_HASH` (`scrypt`), signed `HttpOnly` cookie session, and `X-CSRF-Token` verification.
   - Organizer creates a campaign (Live or Test Mode), adds participants (`S, E, N, I, O, R, Q, A` on `main`; `S, Q, A` on `test-3-members`), assigns interactions, and configures the Senior QA recipient (either a separate person or one of the participants).
2. **Manual Email Dispatch**:
   - Organizer opens **Preview All Emails**, copies each individualized email/link, sends them from Outlook, and clicks **Mark Sent** / **Mark Final Sent** to record logs in `email_logs`.
   - Participant emails and `/p/{token}` pages never reveal `SENIORQA`, other participants' letters, or gift/location spoilers.
3. **Participant Links (`/p/{token}`)**:
   - Independent and order-free; refreshing preserves the same assigned letter and completion state.
   - 8 distinct interactive Christmas components (`frontend/src/components/interactions/`):
     - `scratch_card` (default `S`) — Canvas scratch-to-reveal Christmas card + accessible reveal button
     - `envelope` (default `E`) — Wax-sealed Christmas envelope
     - `hidden_scene` (default `N`) — Festive midnight parlor search scene
     - `constellation` (default `I`) — Star-connecting winter constellation
     - `wheel` (default `O`) — Spinning Solstice Mystery Wheel
     - `decrypt_doc` (default `R`) — North Pole classified dossier cipher scanner
     - `gift_box` (default `Q`) — Multi-step glowing Christmas parcel
     - `golden_door` (default `A`) — Three-lock golden vault door
4. **Physical Gathering**:
   - Colleagues gather in the office, combine their letters to discover **SENIORQA**, and the holder of letter **A** tells **Sathish Kumar** (the Senior QA recipient) to check their email and open `/final/{token}`.
5. **7-Star Restaurant Final Page (`/final/{token}` — `frontend/src/pages/FinalPage.tsx`)**:
   - Always starts from the entrance on every page load (never pre-revealed on refresh/reopen).
   - **Stage 1 (`outside` / `entering`)**: Shows **VIP Reservation for Sathish Kumar** outside **The Taj Mahal Palace** (`★★★★★★★`) with red carpet and grand doors. Clicking **Open the Door** (or the doors) swings them open into the restaurant.
   - **Stage 2 (`menu`)**: Asks **Veg or Non-Veg?** with no upfront spoiler or `404` hint. Moving the cursor near **🍖 Non-Veg** (or trying to tap/focus it) makes **Non-Veg** jump out of reach with cheeky waiter reactions.
   - **Stage 3 (`table`)**: Clicking **🌿 Veg** shows *"Sorry for That — You Have Chosen Veg!"* above a candlelit table and silver covered food dish (**Open Covered Food**).
   - **Stage 4 (`countdown`)**: Lifting the cover triggers a **`5 → 4 → 3 → 2 → 1 → 0`** countdown.
   - **Stage 5 (`torch`)**: After `0`, the screen turns **pitch black** (`#000000`) with a hint banner at the top. Moving the mouse (or sliding a finger on mobile) illuminates a torchlight spotlight over the zoomed letter; stopping cursor movement turns the screen black again.
   - The zoomed letter displays the **editable `Final Letter Heading` and `Final Letter Text`** saved in `/admin`.

---

## 3b. Retro Arcade Layer (added on `test-3-members`)

The core flow above is unchanged. On top of it:

- **4 new selectable interactions** (pick them per participant in `/admin`; the backend `INTERACTION_CATALOG` feeds the dropdown):
  - `retro_terminal`: 1985 green-screen "North Pole Mainframe". Real commands (`help`, `ls -a`, `cat`, `decrypt`, `sudo`, `fortune`…), ↑/↓ history, Tab completion. Password `hohoho` (hinted in `readme.txt`).
  - `pixel_snake`: "Reindeer Sleigh Run", a snake-genre game. 5 ornaments light up a hidden 5×7 pixel letter. Arrows/WASD/swipe/on-screen D-pad.
  - `ice_breaker`: "Ice Wall Breaker", a brick breaker. Clear the ice covering a golden letter; falling gifts widen the paddle.
  - `jingle_memory`: "Jingle Bell Memory", a watch-and-repeat game with 4 bells and 3 rounds (keys 1–4).
  - Each one keeps an accessible one-click completion button, the same as the original 8.
- **Shared tech**: canvas particle snow with pointer wind and depth parallax (`SnowBackdrop.tsx`), physics confetti on completion (`ConfettiBurst.tsx`), 8-bit chiptune synth with an LFSR noise channel (`utils/sound.ts` → `playChip`/`playTone`), Vibration API haptics (`utils/haptics.ts`), bitmap font (`utils/pixelFont.ts`), CRT cabinet frame (`interactions/retro/RetroCabinet.tsx`).
- **Easter eggs**: Konami code (↑↑↓↓←→←→BA), or tapping the "Private Festive Clue" badge 7 times, toggles a site-wide **8-BIT MODE** (`utils/retroMode.ts`, saved in localStorage). A DevTools console greeting hints at it, and so does the terminal's `.secret` file.
- Not yet synced to `main`.

## 4. Directory & Key File Map

```text
E:\Personal\Office_delulu\
├── .env                        # Local secrets (gitignored — NEVER commit)
├── .env.example                # Variable reference template
├── .gitignore
├── PROJECT_HANDOFF.md          # This handoff guide
├── README.md
├── docs/
│   ├── ADMIN_GUIDE.md
│   ├── DEPLOYMENT.md           # Cloudflare Pages + Vercel + MongoDB Atlas guide
│   ├── OUTLOOK_SETUP.md        # Optional automated MSAL OAuth setup
│   └── SECRET_SANTA_FLOW.md
├── backend/
│   ├── api/index.py            # Vercel ASGI entrypoint
│   ├── vercel.json             # Vercel routing rewrites
│   ├── pyproject.toml
│   ├── requirements.txt
│   ├── app/
│   │   ├── auth_admin.py       # Cookie session + CSRF manager
│   │   ├── cli.py              # generate-secrets, hash-password, outlook-device-login
│   │   ├── config.py           # Settings (loads root .env / backend/.env)
│   │   ├── graph_mail.py       # Optional Graph sendMail client
│   │   ├── main.py             # FastAPI app factory & CORS
│   │   ├── models.py           # ALLOWED_LETTERS, schemas, interaction catalog
│   │   ├── outlook_oauth.py    # Optional MSAL OAuth service
│   │   ├── rate_limit.py       # In-memory sliding-window rate limiter
│   │   ├── repositories.py     # MongoDB collections & indexes
│   │   ├── routes_admin.py     # Protected /api/admin/* + OAuth callback
│   │   ├── routes_public.py    # /api/health, /api/p/*, /api/final/*
│   │   ├── security.py         # scrypt, HMAC-SHA256, Fernet, secrecy guard
│   │   ├── services.py         # Core campaign, participant, token, email logic
│   │   └── templates_email.py  # HTML & plain-text email templates
│   └── tests/
│       ├── conftest.py
│       ├── test_admin_oauth_and_mail.py
│       └── test_tokens_and_participants.py
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts          # Proxies /api -> http://localhost:8000 in dev
    ├── vitest.config.ts
    ├── public/_redirects       # Cloudflare Pages SPA fallback
    └── src/
        ├── App.tsx
        ├── api.ts
        ├── main.tsx
        ├── setupTests.ts
        ├── types.ts
        ├── styles/theme.css
        ├── utils/sound.ts
        ├── components/
        │   ├── SnowBackdrop.tsx
        │   ├── SoundToggle.tsx
        │   ├── admin/
        │   │   ├── AdminLoginCard.tsx
        │   │   └── EmailPreviewModal.tsx
        │   └── interactions/
        │       ├── InteractionStage.tsx
        │       ├── ScratchCardInteraction.tsx
        │       ├── EnvelopeInteraction.tsx
        │       ├── HiddenSceneInteraction.tsx
        │       ├── ConstellationInteraction.tsx
        │       ├── WheelInteraction.tsx
        │       ├── DecryptDocInteraction.tsx
        │       ├── GiftBoxInteraction.tsx
        │       └── GoldenDoorInteraction.tsx
        ├── pages/
        │   ├── HomePage.tsx
        │   ├── ParticipantPage.tsx
        │   ├── FinalPage.tsx
        │   └── AdminPage.tsx
        └── __tests__/
            ├── final_page.test.tsx
            └── interactions.test.tsx
```

---

## 5. Environment Variables Required

### Local `.env` (already contains `MONGO_URI` and `EMAIL`)
Generate the remaining local keys in `backend/`:
```powershell
cd E:\Personal\Office_delulu\backend
.\.venv\Scripts\python.exe -m app.cli generate-secrets
.\.venv\Scripts\python.exe -m app.cli hash-password
```

Add to root `.env`:
- `MONGODB_DATABASE=office_secret_santa_test` (use `office_secret_santa` for production `main`)
- `ADMIN_USERNAME=admin`
- `ADMIN_PASSWORD_HASH=<from hash-password>`
- `ADMIN_SESSION_SECRET=<from generate-secrets>`
- `TOKEN_HASH_SECRET=<from generate-secrets>`
- `TOKEN_ENCRYPTION_KEY=<from generate-secrets>`
- `FRONTEND_BASE_URL=http://localhost:5173`
- `BACKEND_BASE_URL=http://localhost:8000`
- `CORS_ORIGINS=http://localhost:5173`
- `COOKIE_SECURE=false`
- `COOKIE_SAMESITE=lax`

### Production (Vercel Backend + Cloudflare Pages Frontend)
- **Vercel (`Root Directory: backend`)**:
  - Same secrets above, plus `ENVIRONMENT=production`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none`, `FRONTEND_BASE_URL=https://<pages-domain>.pages.dev`, `CORS_ORIGINS=https://<pages-domain>.pages.dev`, `BACKEND_BASE_URL=https://<vercel-domain>.vercel.app`, and `MONGODB_URI`.
- **Cloudflare Pages (`Root directory: frontend`)**:
  - Build command: `npm run build`
  - Output directory: `dist`
  - Env var: `VITE_API_BASE_URL=https://<vercel-domain>.vercel.app`

---

## 6. Local Run & Test Commands (Windows PowerShell)

```powershell
# Terminal 1 — Backend
cd E:\Personal\Office_delulu\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000

# Terminal 2 — Frontend
cd E:\Personal\Office_delulu\frontend
npm run dev

# Automated Tests & Build
cd E:\Personal\Office_delulu
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -v
npm --prefix frontend test
npm --prefix frontend run build
```

---

## 7. Notes for Next Chat

- Always keep `.env` out of git commits and never paste secrets into chat.
- If updating UI or shared backend features (like `FinalPage.tsx`), sync changes across both `test-3-members` and `main` while preserving `ALLOWED_LETTERS = ("S", "Q", "A")` on `test-3-members` and `("S", "E", "N", "I", "O", "R", "Q", "A")` on `main`.
- **No QR codes** anywhere in the application.
