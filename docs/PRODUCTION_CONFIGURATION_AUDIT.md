# YATRA — Production Configuration & Readiness Audit

**Audit Date:** 2026-11-01  
**Workspace:** `E:\BharatOneYatra\YATRA`  
**Audit Mode:** Read-Only Static & Architectural Analysis (0 code, database, or secret modifications)  
**Status:** Audit Completed — Clear Roadmap to Production  

---

## 1. Executive Summary

This read-only audit inspects the production configuration, environment isolation, secrets hygiene, client-side database persistence, PWA readiness, and cloud synchronization of the **YATRA** offline-first pilgrimage management Progressive Web App (Next.js 16 + Dexie IndexedDB + Supabase PostgreSQL with Row Level Security).

### Key Takeaways
1. **Secrets Hygiene:** `.gitignore` properly excludes all `.env*` files with exception only for `.env.example`. Git staging inspection verified that **zero secrets or environment files are tracked**.
2. **Template Hygiene Finding in `.env.example`:** The sample file `YATRA/.env.example` currently contains a live Supabase project reference (`zsugpkramhwuvoynhadz`) and a real signed public anon JWT token rather than generic placeholders. While anon tokens are client-public by design in Supabase, best security practice mandates replacing them with generic placeholders (`https://<project-ref>.supabase.co`, `<your-anon-key>`) in public templates.
3. **PWA HTTPS Prerequisite:** Progressive Web App service workers (`sw.js`) and Web Manifest functionality strictly require an **HTTPS origin** in production. HTTP deployments will fail to register the service worker, disabling offline caching.
4. **Offline Resilience & Data Isolation:** Dexie operates purely inside the user's browser storage. When offline or unauthenticated, YATRA is 100% operational with zero network calls. Importing BharatOne itineraries never touches pre-existing user expenses, documents, bookings, notes, or checklists.
5. **Supabase RLS Alignment:** The cloud sync engine strictly adheres to Supabase parent-child RLS policies. Parent `trips` has `user_id`, child tables omit `user_id` and link via `trip_id`, avoiding PostgreSQL schema column error `42703`.

---

## 2. Environment Configuration Matrix

| Environment Variable | Category | Required in Prod? | Code Reference | Default / Fallback | Production Guidance |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Cloud Sync | Optional | `lib/supabase.ts:42` | `localStorage` or none | Canonical HTTPS URL of the Supabase project (e.g. `https://xyzcompany.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Cloud Sync | Optional | `lib/supabase.ts:50` | `localStorage` or none | Public publishable token. Safe for client-side bundle. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cloud Sync | Optional | `lib/supabase.ts:51` | `localStorage` or none | Legacy public anon JWT token. Supported interchangeably with publishable key. |
| `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET` | Attachments | Optional | `.env.example:13` | `trip-documents` | Supabase Storage bucket for ticket PDFs and photo attachments. |
| `NEXT_PUBLIC_APP_ENV` | Diagnostics | Optional | `.env.example:16` | None | Set to `production` for production builds. |

> [!NOTE]
> All Supabase settings in YATRA can also be entered dynamically at runtime by the user through the **Settings / Cloud** UI and stored in browser `localStorage`. Hardcoding them into environment variables is entirely optional.

---

## 3. YATRA Subsystem Audits

### 3.1. Supabase Security & RLS Compliance
- **Client Security Guardrail (`src/lib/supabase.ts:25-32`):**
  ```typescript
  export function isValidSupabaseKey(key?: string): boolean {
    if (!key) return false;
    const trimmed = key.trim();
    if (trimmed.length < 10) return false;
    // Security guardrail: Never allow service_role key in client-side code
    if (trimmed.toLowerCase().includes('service_role')) return false;
    return true;
  }
  ```
  - The client strictly rejects any key containing `service_role`, preventing catastrophic administrative bypass in client bundles.
- **Foreign-Key Topological Order (`src/lib/sync.ts`):**
  - Synchronization pushes records in strict topological dependency: `trips` first, followed by child tables `itinerary_days`, `itinerary_items`, `expenses`, `documents`, `transport_legs`, `accommodations`, `places`, `checklists`, `notes`.
- **PostgreSQL RLS Alignment:**
  - `formatRecordForPostgres('trips', ...)` attaches `user_id: activeUserId`.
  - `formatRecordForPostgres('itinerary_days', ...)` strips `user_id`.
  - Child RLS policy `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` is satisfied cleanly without error `42703`.
- **Sync Idempotency:**
  - All upsert operations use `{ onConflict: 'id' }`, preventing duplicate records or primary key conflicts during network retries.

### 3.2. Offline Startup & IndexedDB Persistence
- **Database Architecture (`src/lib/db.ts`):**
  - Database name: `YatraPilgrimageDB`, Dexie Schema Version: `1`.
  - 13 indexed tables covering trips, itinerary, finances, bookings, documents, transit, accommodations, places, checklists, notes, sync queue, and metadata.
  - Zero migration debt: No schema alterations required for Phase 4 or Phase 5.
- **Canonical Pilgrimage Preservation:**
  - `ensureCanonicalTripSeeded()` seeds the canonical 19-day Jyotirlinga pilgrimage trip (`CONFIRMED_PILGRIMAGE_TRIP`) idempotently upon first launch.
  - Preserves user edits without resurrecting deleted items.
- **Service Worker (`public/sw.js`):**
  - Caches HTML shell, CSS, JavaScript, icons, and PDF worker script (`pdf.worker.min.mjs`).
  - Verified by 17 automated tests in `tests/service_worker_pwa.test.ts`.

### 3.3. Backup & Restore Safety
- **Full Backup:** Produces `yatra-backup-YYYY-MM-DD.json`.
- **Confirmation Protection:** Prompts with `ConfirmModal` before executing full database wipe/restore.
- **Smart Format Router (`page.tsx:1874-1882`):**
  - If a user inadvertently selects a BharatOne itinerary export (`format === 'bharatone-yatra-v1'`) in the Restore Backup input, YATRA automatically routes the file to the non-destructive `BharatOneImportModal` instead of replacing the database.

### 3.4. BharatOne Import Engine (`src/lib/bharatone-import.ts`)
- **Size Ceiling:** 512 KB pre-parse check (`MAX_IMPORT_SIZE_BYTES`).
- **Duplicate Prevention:**
  - Same `exportId`: Blocked with alert banner and "View Trip in Vault" shortcut.
  - Colliding Title: Disambiguated as `${title} (Imported)`.
- **Atomic Transactions:** Single Dexie transaction across all 5 affected tables with automatic rollback on error.
- **Private Data Protection:** Verified that existing expenses, documents, bookings, notes, checklists, and transport legs remain untouched.

---

## 4. Production Build and Start Commands

```bash
# 1. Install dependencies
npm install

# 2. Run test verification
npm test

# 3. Compile Next.js Production Build
npm run build

# 4. Start Production Server (Port 3000 by default, or configurable via -p)
npm run start -- -p 3001
```

---

## 5. Audit Findings & Categorization

| Severity | ID | Classification | Finding / Observation | Impact | Recommended Production Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Medium** | CFG-YA-01 | **Requires Manual Action** | Live project token in `YATRA/.env.example` | The example configuration file contains an active Supabase project reference and public anon JWT. | Replace live credentials in `.env.example` with generic placeholders (`https://your-project.supabase.co`). |
| **Medium** | CFG-YA-02 | **Requires Manual Action** | HTTPS mandatory for PWA Service Worker | Browsers disable Service Worker registration on unencrypted HTTP (except `localhost`). | Deploy YATRA strictly behind an HTTPS reverse proxy or CDN with valid TLS certificates. |
| **Low** | CFG-YA-03 | **Verified Architecture** | Storage bucket name configuration | `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET` defaults to `trip-documents`. | Ensure bucket `trip-documents` is created with authenticated RLS read/write policies in Supabase Storage. |
| **Low** | CFG-YA-04 | **Verified Architecture** | `api/sync` development endpoint | `src/app/api/sync/route.ts` uses `os.tmpdir()` for local file relay testing. | Ensure `api/sync` is disabled or ignored in multi-instance production deployments (Supabase cloud sync is preferred). |

---

## 6. Verification Status Summary

- **Verified by Automated Tests:**
  - TypeScript compilation (0 errors).
  - Next.js production build (static pages generated cleanly).
  - All 530 automated test cases passing across 60 test files.
  - Real BharatOne export handoff, preview, cancel safety, atomic import, day navigation, and duplicate rejection.
  - Offline startup and service worker cache behavior (17 tests).
  - Supabase parent-child RLS formatting (user_id on parent, omitted on child).
- **Not Verified (Requires Real Production Infrastructure):**
  - Live Supabase cloud sync against production tables with concurrent multi-device writes.
  - Live Supabase Storage file upload and thumbnail generation on physical mobile devices.
- **Requires Manual Pre-Deployment Action:**
  - Deploy over HTTPS with valid SSL/TLS certificates.
  - Create `trip-documents` bucket in Supabase Storage with appropriate RLS policies.
  - Sanitize `.env.example` to remove the live project reference.

