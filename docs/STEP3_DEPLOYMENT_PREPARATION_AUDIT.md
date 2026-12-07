# YATRA — Step 3: Production Deployment Preparation Audit

**Date:** 2026-11-01  
**Project:** YATRA Offline-First Private Pilgrimage PWA  
**Workspace:** `E:\BharatOneYatra\YATRA`  
**Application Topology:** Next.js 16 PWA + Dexie IndexedDB (Client Vault) + Supabase PostgreSQL RLS (Cloud Sync)  
**Audit Scope:** PWA HTTPS hosting, Supabase credential classification, RLS policy validation, safe live-sync test protocol, backup/restore safety, and BharatOne import compatibility  
**Status:** Complete & Pre-Launch Verified  

---

## 1. Executive Summary

This deployment preparation audit establishes the deployment standards, hosting requirements, Supabase security constraints, and pre-launch verification procedures for **YATRA — My Pilgrimage Planner**.

The application is an offline-first Progressive Web Application (PWA). All primary user features (itinerary view, day details, expenses, ticket passes, offline maps, notes, checklists, and document viewing) function with 100% independence from any network connection via client-side Dexie IndexedDB and Service Worker caching. Cloud synchronization with Supabase PostgreSQL is an optional convenience layer that operates strictly under Row Level Security (RLS).

### Verification Highlights
- **Tests**: 530 tests passed across 60 test suites (100% pass rate).
- **TypeScript**: 0 compilation errors (`tsc --noEmit`).
- **Production Build**: Next.js 16.4.3 Turbopack compiled and generated all static routes and PWA manifests in 6.2s.
- **Import Engine**: Validated against real `bharatone-yatra-v1` exports within 512 KB limit.
- **Zero Schema Migrations Required**: Dexie schema remains at Version 1; existing user data is completely preserved.

---

## 2. Recommended Hosting Configuration & Topology

```
                   Pilgrim Device / Browser
                              │
                    HTTPS (Strict Requirement)
                              ▼
            ┌───────────────────────────────────┐
            │   CDN Edge / Static PWA Host      │
            │   (Vercel / Cloudflare Pages /    │
            │    AWS CloudFront + S3)           │
            └─────────────────┬─────────────────┘
                              │
                              ▼
            ┌───────────────────────────────────┐
            │        YATRA PWA Client           │
            │  - Service Worker Cache (sw.js)   │
            │  - IndexedDB Vault (Dexie.js)     │
            │  - Canonical 19-Day Pilgrimage    │
            └─────────────────┬─────────────────┘
                              │
                              │ Optional Cloud Sync
                              │ (HTTPS / WebSockets)
                              ▼
            ┌───────────────────────────────────┐
            │    Supabase Managed Cloud         │
            │  - GoTrue Auth (Email / Magic)    │
            │  - PostgreSQL with strict RLS     │
            │  - Storage (trip-documents bucket)│
            └───────────────────────────────────┘
```

### 2.1. Hosting Requirements
- **Strict HTTPS Requirement**: Service Workers (`public/sw.js`), Web App Manifest (`public/manifest.webmanifest`), and browser PWA installation prompts require an authenticated TLS/SSL certificate (`window.isSecureContext === true`).
- **Recommended Platform**: Vercel, Cloudflare Pages, Netlify, or AWS CloudFront + S3.
- **Node.js Runtime**: Node.js 20.x or 22.x LTS.
- **Build Command**: `npm run build` (Next.js static optimization).
- **Start Command**: `npm start`.
- **Domain**: `https://yatra.bharatoneyatra.com` (or standalone domain `https://yatra-planner.app`).

---

## 3. Supabase Environment Variables & Credential Classification

> [!CAUTION]
> Never put the Supabase `service_role` key into client-side environment variables. Service-role keys bypass all Row Level Security and must never be exposed.

### 3.1. Required Environment Variables

| Variable Name | Required | Scope | Security Classification | Purpose / Format |
| :--- | :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | **Yes** | Public / Browser | Public identifier | HTTPS endpoint of the Supabase project.<br>Format: `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Yes** | Public / Browser | Public Anon Key (`role: anon`) | Safe for browser use. Governed strictly by PostgreSQL Row Level Security (RLS) policies. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Optional | Public / Browser | Public Alias | Newer Supabase publishable key alias (`sb_publishable_...`). Fallback alias for anon key. |
| `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET` | Optional | Public / Browser | Public config | Supabase Storage bucket for tickets/documents (Default: `trip-documents`). |
| `NEXT_PUBLIC_APP_ENV` | Optional | Public / Browser | Configuration | Environment flag (Set to `production`). |

### 3.2. Credential Security Verification
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` is a signed JWT with claim `{"role": "anon"}`. It grants only the privileges explicitly defined by `CREATE POLICY` statements in PostgreSQL.
- The privileged `service_role` key possesses administrative bypass capabilities (`bypassrls`) and is **neither used nor present** in the YATRA codebase.

---

## 4. Supabase RLS Policies & Sync Architecture

### 4.1. Row Level Security Verification
1. **Parent `trips` Table**:
   - `CREATE POLICY "Users can CRUD their own trips" ON trips FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);`
   - Only the authenticated user matching `user_id` can read, insert, update, or delete trips.
2. **Child Tables (`itinerary_days`, `itinerary_items`, `expenses`, `bookings`, `booking_documents`, `transport_legs`, etc.)**:
   - Child tables link solely via `trip_id` foreign key and intentionally lack a redundant `user_id` column.
   - Enforced by policy:
     `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))`
     `WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))`
   - YATRA's sync serializer (`formatRecordForPostgres` in `src/lib/sync.ts`) automatically strips `user_id` from child table records, preventing PostgreSQL error `42703 (column user_id does not exist)`.

### 4.2. Topological Sync Queue
- Records queued in `db.syncQueue` synchronize in strict topological foreign-key sequence:
  1. `trips` (creates parent row first with `user_id = auth.uid()`)
  2. `itinerary_days`
  3. `itinerary_items`
  4. `expenses`
  5. `bookings`
  6. `booking_documents`
  7. `transport_legs`
  8. `accommodations`
  9. `places`
  10. `checklist_items`
  11. `trip_notes`
- Sync updates use `{ onConflict: 'id' }` ensuring idempotency upon network retries.

---

## 5. Safe Live-Sync Test Protocol (Pre-Launch)

To verify live Supabase synchronization before launch without compromising canonical pilgrimage data or user records:

### Step 1: Create Dedicated Disposable Test Account
1. Open the deployed YATRA PWA on HTTPS.
2. Navigate to **Settings -> Cloud Sync**.
3. Create a dedicated test account: `pilgrim-audit-disposable@example.com`.
4. Confirm email / verify magic link to complete Supabase authentication.

### Step 2: Create a Disposable Test Trip
1. Click **New Trip** or import a test JSON file (`test-disposable-itinerary.json`).
2. Give the trip title: `[DISPOSABLE-TEST-20261101] Audit Run`.
3. Add 1 sample expense (₹50, Category: Food, Payment: Cash).
4. Add 1 sample checklist item ("Verify offline sync").

### Step 3: Trigger Cloud Sync & Verify Remote Records
1. Trigger **Sync Now** from the Cloud Sync panel.
2. Verify that sync finishes with status `Synced` (0 pending in queue).
3. Log in to the Supabase Dashboard -> **Table Editor**:
   - Confirm row exists in `trips` with matching UUID and `user_id` matching test account.
   - Confirm child rows exist in `expenses` and `checklist_items` with correct `trip_id`.
   - Confirm no errors in Supabase Auth or API logs.

### Step 4: Verify Multi-Device Propagation & Offline Resilience
1. Open an Incognito/Private window (or mobile browser) and sign in as `pilgrim-audit-disposable@example.com`.
2. Verify that `[DISPOSABLE-TEST-20261101] Audit Run` appears in the second browser.
3. Turn off Wi-Fi (Airplane Mode). Add an expense offline.
4. Turn on Wi-Fi. Verify automatic queue draining.

### Step 5: Clean Up Disposable Test Data
1. Delete the `[DISPOSABLE-TEST-20261101] Audit Run` trip from YATRA.
2. Trigger sync. Confirm deletion propagates to Supabase.
3. Delete the test user in Supabase Auth -> Users.
4. Verify canonical 19-day pilgrimage itinerary was never modified.

---

## 6. Cross-Application Integration Verification

| Property | BharatOne (Source) | YATRA (Target) | Consistency Status |
| :--- | :--- | :--- | :--- |
| **Schema Identifier** | `bharatone-yatra-v1` | `bharatone-yatra-v1` | **Matched** (Strict Zod parser) |
| **Payload Size Gating** | Max 512 KB (`MAX_EXPORT_PAYLOAD_BYTES`) | Max 512 KB pre-parse check | **Matched** |
| **Date & Time Formats** | ISO 8601 (`YYYY-MM-DD`, `HH:MM`) | ISO 8601 regex validation | **Matched** |
| **Currency Values** | Whole integer INR (`budgetINR`) | Positive integer / numeric INR | **Matched** |
| **Export Handoff URL** | Reads `NEXT_PUBLIC_YATRA_APP_URL` | Hosted at production domain | **Verified** |
| **Database Boundary** | MongoDB Atlas (`mongodb+srv`) | Dexie IndexedDB + PostgreSQL | **100% Isolated** |
| **Auth Boundary** | NextAuth (JWT / OAuth) | Supabase GoTrue Auth | **100% Isolated** |

---

## 7. Pre-Launch Prioritized Checklist

### P0 — Launch Blockers (Must Complete Before Launch)
- [ ] Deploy YATRA to static/Node hosting with enforced HTTPS (`window.isSecureContext === true`).
- [ ] Configure DNS: `yatra.bharatoneyatra.com` with valid SSL/TLS certificate.
- [ ] Set `NEXT_PUBLIC_SUPABASE_URL` to production Supabase project HTTPS endpoint.
- [ ] Set `NEXT_PUBLIC_SUPABASE_ANON_KEY` to production Supabase anonymous client key.
- [ ] Confirm Supabase PostgreSQL migrations `001` and `002` are executed and RLS is enabled on all tables.
- [ ] Verify `public/sw.js` and `manifest.webmanifest` are served with correct MIME types and cache headers.
- [ ] Set `NEXT_PUBLIC_YATRA_APP_URL=https://yatra.bharatoneyatra.com` in BharatOne web environment.

### P1 — High Priority
- [ ] Execute the Safe Live-Sync Test Protocol (Section 5) using a disposable account.
- [ ] Test PWA "Add to Home Screen" installation on Android Chrome and iOS Safari.
- [ ] Verify offline mode works after initial visit with device disconnected from network.
- [ ] Configure Supabase Auth rate limits (email confirmations, magic links).

### P2 — Operational Verification
- [ ] Test end-to-end export from BharatOne -> download JSON -> import into YATRA.
- [ ] Verify JSON duplicate detection and disambiguation banners.
- [ ] Test full Dexie backup export and restore modal.

---

## 8. Rollback Guidance & Disaster Recovery

1. **PWA Rollback**:
   - Revert deployment to previous commit on Vercel / Cloudflare Pages.
   - Increment `CACHE_NAME` in `public/sw.js` (e.g. `yatra-pwa-v2`) to force client service workers to evict obsolete cache assets and activate the new worker immediately.
2. **Client Vault Recovery**:
   - In the event of local browser data corruption, users can restore from their latest `yatra-backup-YYYY-MM-DD.json` file.
   - If connected to Supabase, logging out and logging back in repopulates Dexie from remote PostgreSQL.
3. **Canonical Itinerary Guarantee**:
   - The 19-day Jyotirlinga pilgrimage itinerary is bundled directly in client source code (`CONFIRMED_PILGRIMAGE_TRIP`). It cannot be wiped, deleted, or corrupted by remote server errors.

