# NIKDHARA — Google Cloud Owner Setup Guide (Production Google Drive Backup)

This guide explains how the **NIKDHARA application owner** configures real Google OAuth 2.0 credentials so every NIKDHARA user can connect **their own Google Drive account** and back up their travel memories securely.

> **Security Rule:** Never hardcode personal Gmail accounts, never commit secrets to Git, and never place OAuth secrets in `NEXT_PUBLIC_*` environment variables.

---

## 1. Create or Select the Google Cloud Project
1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Create or select the dedicated **NIKDHARA** project.
3. Go to **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.

---

## 2. Configure the OAuth Consent Screen
1. Go to **Google Auth platform → Branding / OAuth consent screen**.
2. Choose **External** (so any NIKDHARA user can sign in with their own Google account).
3. Fill in:
   - **App name:** `NIKDHARA`
   - **User support email:** your official support email
   - **App logo:** NIKDHARA logo
   - **Application home page:** your production web URL (e.g. `https://app.nikdhara.in`)
   - **Privacy Policy & Terms of Service URLs:** hosted HTTPS pages on your domain
   - **Developer contact email:** your owner email
4. Under **Data Access / Scopes**, add **only** the least-privilege scopes NIKDHARA uses:
   - `https://www.googleapis.com/auth/drive.file` (access only to folders/files created or opened by NIKDHARA)
   - `https://www.googleapis.com/auth/userinfo.email` (displays the user's connected Gmail address)

> **Testing vs. Production Audience:**
> - While **Publishing status = Testing**, Google restricts sign-in to up to 100 explicitly listed **Test Users**. Do **not** treat adding a test Gmail as production readiness.
> - Before public launch, click **Publish App** and complete Google's **OAuth App Verification** (branding + scope justification review). Note that `drive.file` is significantly lower-friction than full `drive` access, but verification is still required when publishing externally.

---

## 3. Create the OAuth 2.0 Web Client
1. Go to **Google Auth platform → Clients → Create Client → Web application**.
2. Name it `NIKDHARA Web & API Server`.
3. Add **Authorized JavaScript origins**:
   - Development: `http://localhost:3000`
   - Production: `https://<your-production-domain>`
4. Add **Authorized redirect URIs**:
   - Development: `http://localhost:3000/api/gdrive/callback`
   - Production: `https://<your-production-domain>/api/gdrive/callback`
5. Save and copy the **Client ID** and **Client Secret**.

---

## 4. Configure Server & Build Environment Variables
Add these variables to your **server host** (e.g. Vercel Project Settings → Environment Variables, and `.env.local` for local dev — never commit `.env.local`):

```bash
# Required server-only Google OAuth secrets
GOOGLE_CLIENT_ID=<your-client-id>
GOOGLE_CLIENT_SECRET=<your-client-secret>
GOOGLE_REDIRECT_URI=https://nikdhara.vercel.app/api/gdrive/callback

# Required 32+ char secret to encrypt Google refresh/access tokens & PKCE verifiers at rest (AES-256-GCM)
GOOGLE_OAUTH_ENCRYPTION_KEY=<generate-random-64-hex-chars>

# Required server-only Supabase credentials for persistent OAuth state & Drive token storage
# NEVER expose SUPABASE_SERVICE_ROLE_KEY as NEXT_PUBLIC_* or bundle it into client/APK builds
SUPABASE_URL=https://<your-supabase-project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<your-supabase-service-role-key>

# Feature toggle
GOOGLE_DRIVE_BACKUP_ENABLED=true

# Required for static Android APK builds so the app hits your production API server
NEXT_PUBLIC_API_BASE_URL=https://nikdhara.vercel.app
```

> **Important (Production Behavior):** In production (`NODE_ENV=production` or `VERCEL=1`), NIKDHARA requires `SUPABASE_SERVICE_ROLE_KEY` and `GOOGLE_OAUTH_ENCRYPTION_KEY` and will fail closed rather than falling back to ephemeral `/tmp` storage.

---

## 5. Apply Supabase Database Migration
Run [006_gdrive_backup_system.sql](file:///e:/BharatOneYatra/YATRA/supabase/migrations/006_gdrive_backup_system.sql) in your Supabase SQL Editor so:
- `gdrive_oauth_states` (short single-use 10-minute OAuth state + encrypted PKCE verifier storage with RLS enabled and zero anon/auth policies — server-only via `SUPABASE_SERVICE_ROLE_KEY`)
- `user_gdrive_connections` (per-user encrypted tokens, `backup_status`, `last_error`)
- `gdrive_folder_mappings`, `gdrive_backup_records`, and `gdrive_backup_settings`
all have Row Level Security configured.

---

## 6. Restart, Verify & Test
1. Restart/redeploy your Next.js server (and rebuild the Android APK with `NEXT_PUBLIC_API_BASE_URL` set).
2. Sign in to NIKDHARA with a real account, open **Profile → Google Drive Backup → Connect to Drive**.
3. Complete Google OAuth consent, confirm your real Gmail appears, upload a photo/video/vault, and verify it appears under `My Drive / NIKDHARA/` in Google Drive.
