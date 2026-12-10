# Microsoft Outlook OAuth Setup Guide

This application sends emails using your own Outlook account via **Microsoft Graph (`POST /v1.0/me/sendMail`)** and **delegated OAuth 2.0 (MSAL)**. Your Outlook password is **never** entered into `.env`, source code, or the application.

## Step 1: Create a Microsoft Entra App Registration

1. Sign in to the [Microsoft Entra Admin Center](https://entra.microsoft.com/) (or Azure Portal -> **App registrations**) using a Microsoft account.
2. Go to **Identity** -> **Applications** -> **App registrations** -> **New registration**.
3. Fill in:
   - **Name**: `Office Christmas Mystery Mailer` (or any name you prefer).
   - **Supported account types**: Select **Accounts in any organizational directory (Any Microsoft Entra ID tenant - Multitenant) and personal Microsoft accounts (e.g. Skype, Xbox)** (or **Personal Microsoft accounts only** if using only Outlook.com).
   - **Redirect URI**:
     - Platform: **Web**
     - Local URL: `http://localhost:8000/api/auth/microsoft/callback`
4. Click **Register**.

## Step 2: Copy Your Application (Client) ID

On the app's **Overview** page, copy:
- **Application (client) ID** -> set this as `MICROSOFT_CLIENT_ID` in `.env` (and in your backend hosting env vars).

## Step 3: Create a Client Secret (Recommended for Web Backend)

Because the FastAPI backend uses a **Web** redirect URI (`ConfidentialClientApplication`):
1. Go to **Certificates & secrets** -> **Client secrets** -> **New client secret**.
2. Add a description and expiry (e.g., 6 months), then click **Add**.
3. Copy the **Value** immediately (not the Secret ID) -> set this as `MICROSOFT_CLIENT_SECRET`.

*(Alternative for local dev only: if you prefer not to create a client secret during local testing, enable **Authentication -> Advanced settings -> Allow public client flows = Yes** and run `python -m app.cli outlook-device-login` in `backend/`.)*

## Step 4: Add Delegated Microsoft Graph Permissions

1. Go to **API permissions** -> **Add a permission** -> **Microsoft Graph** -> **Delegated permissions**.
2. Add:
   - `Mail.Send`
   - `User.Read`
3. Click **Add permissions**. (Admin consent is not required for personal Outlook.com accounts; you consent interactively when signing in.)

## Step 5: Add Production Redirect URI Later

Once your backend is deployed (e.g., on Render), return to **Authentication -> Web -> Redirect URIs** and add:
- `https://<your-backend-domain>/api/auth/microsoft/callback`

And update `MICROSOFT_REDIRECT_URI` in your production backend environment variables to match it exactly.

## Step 6: Connect Outlook in the Admin Dashboard

1. Open `/admin` and sign in with your admin credentials.
2. In the **Microsoft Outlook Mail** panel, click **Connect Outlook**.
3. Sign in on Microsoft's official login page and approve `Mail.Send` + `User.Read`.
4. You will be redirected back to `/admin` showing **Connected** with your Outlook address.

## Personal Outlook.com Notes & Limitations

- Use `MICROSOFT_AUTHORITY=https://login.microsoftonline.com/common` (or `consumers` for personal-only apps).
- Never use basic username/password SMTP (`smtp.office365.com`); Microsoft disables basic auth and this app intentionally blocks password-based SMTP fallback.
- Newly created Outlook.com accounts can have lower daily/hourly sending limits from Microsoft. Send a single test email first, and wait a short moment if Microsoft throttles (the backend automatically retries transient `429` responses and spaces out the 8 emails).
- If consent is revoked or a refresh token expires, the dashboard marks Outlook as **Reconnect Needed** — click **Connect Outlook** again to re-authenticate.
