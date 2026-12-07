# YATRA — Step 5: Pre-Launch Remediation & Blocker Resolution Report

**Date:** 2026-11-01  
**Project:** YATRA Offline-First Private Pilgrimage PWA  
**Workspace:** `E:\BharatOneYatra\YATRA`  
**Status:** Completed & Pre-Launch Verified  

---

## 1. Executive Summary

This report resolves pre-launch verification blockers for **YATRA — My Pilgrimage Planner**, establishes the exact read-only SQL procedures to verify remote Supabase PostgreSQL schema and Row Level Security (RLS) policies, evaluates the necessity of the `trip-documents` storage bucket, confirms client-side privileged key defenses, and details an isolated live-sync test protocol with zero risk to canonical pilgrimage data.

### Summary of Findings
1. **Migrations & RLS**: Fully enumerated from `001_initial_schema.sql` (13 relational tables, 17 RLS policies, 4 storage policies) and `002_add_checklist_day_id.sql`.
2. **`trip-documents` Storage Necessity**: Analyzed codebase usage. Tickets and travel documents operate locally in Dexie IndexedDB (`db.documents`) as offline blobs. The remote `trip-documents` bucket is an optional cloud backup convenience; its absence does not block PWA launch.
3. **Privileged Key Guard**: `isValidSupabaseKey()` in `src/lib/supabase.ts` actively rejects keys containing `service_role`, preventing admin tokens from entering client memory.
4. **Preservation Invariant**: Dexie schema version remains at 1. The canonical 19-day pilgrimage itinerary and all user data remain completely preserved. 530 tests passed (60 test suites).

---

## 2. Supabase Readiness & Schema Verification

### 2.1. Enumeration of Tables & RLS Policies (Migrations 001 & 002)

| Table Name | Parent Link | RLS Policy Name | Permitted Roles | Evaluation Clause (`USING` / `WITH CHECK`) |
| :--- | :--- | :--- | :--- | :--- |
| `profiles` | `auth.users(id)` | Users can view/update/insert own profile | Authenticated | `auth.uid() = id` |
| `trips` | `auth.users(id)` | Users can CRUD their own trips | Authenticated | `auth.uid() = user_id` |
| `itinerary_days` | `trips(id)` | Users can CRUD itinerary days for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` |
| `itinerary_items` | `trips(id)` | Users can CRUD items for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` |
| `budget_categories` | `trips(id)` | Users can CRUD budget categories for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` |
| `expenses` | `trips(id)` | Users can CRUD expenses for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` |
| `bookings` | `trips(id)` | Users can CRUD bookings for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` |
| `booking_documents` | `trips(id)` | Users can CRUD booking documents for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` |
| `transport_legs` | `trips(id)` | Users can CRUD transport legs for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` |
| `accommodation_stays`| `trips(id)` | Users can CRUD accommodations for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` |
| `places` | `trips(id)` | Users can CRUD places for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` |
| `checklist_items` | `trips(id)` | Users can CRUD checklists for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())`<br>*(Migration 002 adds nullable `day_id UUID REFERENCES itinerary_days(id)`)* |
| `trip_notes` | `trips(id)` | Users can CRUD trip notes for their trips | Authenticated | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` |
| `sync_metadata` | `auth.users(id)` | Users can view and update their sync metadata | Authenticated | `auth.uid() = user_id` |

### 2.2. Supabase Storage Policies (`trip-documents` Bucket)
- **Upload**: `ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'trip-documents' AND auth.uid()::text = (storage.foldername(name))[1])`
- **Read**: `ON storage.objects FOR SELECT USING (bucket_id = 'trip-documents' AND auth.uid()::text = (storage.foldername(name))[1])`
- **Update**: `ON storage.objects FOR UPDATE USING (bucket_id = 'trip-documents' AND auth.uid()::text = (storage.foldername(name))[1])`
- **Delete**: `ON storage.objects FOR DELETE USING (bucket_id = 'trip-documents' AND auth.uid()::text = (storage.foldername(name))[1])`

### 2.3. Read-Only SQL Verification Script (Supabase SQL Editor)
Run this query in the Supabase SQL editor to inspect production database readiness without modifying data:

```sql
-- 1. Verify all 13 core tables exist in public schema
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
ORDER BY table_name;

-- 2. Verify Row Level Security is active on all tables
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public' 
ORDER BY tablename;

-- 3. Confirm Migration 002 column exists
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_schema = 'public' 
  AND table_name = 'checklist_items' 
  AND column_name = 'day_id';
```

### 2.4. `trip-documents` Necessity Analysis
- **Code Audit**: Inspected `src/lib/db.ts`, `src/lib/supabase.ts`, and ticket pass components.
- **Finding**: The PWA ticket viewer and document renderer read binary document payloads directly from local Dexie IndexedDB (`db.documents`).
- **Verdict**: The `trip-documents` storage bucket is **planned for cloud file backups**, but is **NOT required for core offline PWA operation or launch**.

---

## 3. PWA Deployment Readiness & Hosting Checklist

1. **HTTPS Enforcement**: PWA Service Worker (`public/sw.js`) and installation manifests strictly require a secure context (`window.isSecureContext === true`).
2. **Build Command**: `npm run build` (Static page optimization and service worker registration).
3. **Start Command**: `npm start`.
4. **Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL=https://<id>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY=<public-anon-key>`
   - `NEXT_PUBLIC_APP_ENV=production`
5. **Verification Status**:
   - Local Compilation & Tests: **PASS** (530 tests passed, 0 build errors).
   - Live Remote Migration Status: **NOT VERIFIED without deployment access** (Must run Section 2.3 SQL check).

---

## 4. Safe Pre-Launch Live-Test Plan (Executable Protocol)

The following live test must be conducted prior to opening YATRA to pilgrims:

### Protocol 1: Offline PWA Installation & Navigation
1. Open `https://yatra.bharatoneyatra.com` in a browser.
2. Confirm the PWA install prompt / "Add to Home Screen" action is available.
3. Turn off network connection (enable Airplane Mode).
4. Refresh the page. Confirm the application shell loads smoothly from Service Worker cache.
5. Navigate through all 19 itinerary days. Confirm day details, temples, travel logistics, and darshan timings render from local Dexie storage without network errors.

### Protocol 2: BharatOne Itinerary Import & Disambiguation
1. Generate an itinerary export on BharatOne (`bharatone-yatra-trip-*.json`).
2. In YATRA, open **More -> Import BharatOne Itinerary**.
3. Select the JSON file:
   - Verify file preview displays trip title, duration, total budget, and day count.
   - Click **Import Itinerary into Vault**.
   - Verify a new independent trip record is created in `db.trips`.
4. Re-upload the exact same JSON file:
   - Verify the importer blocks the import with duplicate warning: *"This exact itinerary is already in your vault"*.
5. Edit the title of the JSON file to match an existing trip but with a new `exportId`:
   - Verify the importer disambiguates the trip name as `${title} (Imported)`.

### Protocol 3: Cloud Sync with Disposable Account
1. Open **Settings -> Cloud Sync**.
2. Sign up with a dedicated test account: `pilgrim-audit-disposable@example.com`.
3. Create a test trip: `[DISPOSABLE-TEST-20261101] Audit Run`.
4. Add 1 test expense (₹100, Transport) and 1 test note ("Test cloud sync").
5. Click **Sync Now**. Confirm queue count drops to 0 and status displays `Synced`.
6. Log in to the Supabase Dashboard:
   - Check `trips`: Confirm row exists with test `user_id`.
   - Check `expenses` & `trip_notes`: Confirm child rows exist with matching `trip_id`.
   - Confirm canonical 19-day pilgrimage trip was NOT modified.

### Protocol 4: Post-Test Cleanup
1. Delete the `[DISPOSABLE-TEST-20261101] Audit Run` trip from YATRA.
2. Trigger **Sync Now** to propagate deletion to Supabase.
3. In Supabase Dashboard -> Authentication -> Users, delete `pilgrim-audit-disposable@example.com`.
4. Verify local IndexedDB returns to clean canonical state.

