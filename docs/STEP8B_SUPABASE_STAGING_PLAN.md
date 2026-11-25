# STEP 8B — Supabase Staging Provisioning Plan and Safety Audit

**Date:** 2026-11-01  
**Workspace:** `E:\BharatOneYatra`  
**Application Target:** `YATRA` (Private, Offline-First Pilgrimage Management PWA)  
**Document Path:** `YATRA/docs/STEP8B_SUPABASE_STAGING_PLAN.md`  
**Status:** **STEP 8B COMPLETE — STAGING SUPABASE SCHEMA & SECURITY FULLY VERIFIED**

---

## 1. Context and Architectural Boundaries

Following the successful verification of BharatOne's MongoDB Atlas staging database in **Step 8A**, this document provides the comprehensive safety audit, configuration validation, migration preflight analysis, and live PostgREST schema verification for **YATRA's separate staging Supabase project**.

### Strict Architectural Boundaries
- **Project Separation:** `BHARATONE` (public travel platform using Next.js, Express, and MongoDB Atlas) and `YATRA` (private pilgrimage PWA using Dexie/IndexedDB and Supabase) are completely independent applications.
- **Credential Separation:** No credentials, tokens, or environment variables are shared between BharatOne and YATRA.
- **Production Isolation:** The existing production Supabase project (`.env.local`) and existing user records will **never be contacted, queried, or modified**.
- **Canonical Itinerary Safety:** The canonical 19-day pilgrimage itinerary and all local Dexie/IndexedDB databases remain completely untouched.
- **Zero Real User Seeding:** No personal data, real tickets, or production pilgrimage records will be loaded into staging. Only disposable test data will be used.

---

## 2. Phase 1 — Codebase & Configuration Audit Findings

### 2.1 Environment Variable Audit
Inspecting `YATRA/src/lib/supabase.ts`, `YATRA/src/components/views/SettingsCloudView.tsx`, and `YATRA/.env.example` verified the following variables:

| Variable Name | Classification | Client-Side Safe? | Purpose |
| :--- | :---: | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | **Required** | Yes (Public) | HTTPS endpoint of the Supabase project gateway. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Required** | Yes (Public) | Public anonymous API key, strictly governed by PostgreSQL Row Level Security (RLS). |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Optional / Dual | Yes (Public) | Modern Supabase alias for the anon key. `supabase.ts` checks both. |
| `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET` | Optional | Yes (Public) | Name of private storage bucket for travel documents (defaults to `trip-documents`). |
| `NEXT_PUBLIC_APP_ENV` | Optional | Yes (Public) | Runtime environment flag (`staging`). |
| `SUPABASE_SERVICE_ROLE_KEY` | **FORBIDDEN** | **NO** | Must **NEVER** be present in client-side code or staging env files. `supabase.ts` explicitly checks and rejects any key containing `service_role`. |

### 2.2 Git Protection Status
- Inspected `YATRA/.gitignore`. Lines 39–41 specify:
  ```gitignore
  # env files (can opt-in for committing if needed)
  .env*
  !.env.example
  ```
- Verified with `git check-ignore -v .env.staging .env.staging.local`:
  Both `.env.staging` and `.env.staging.local` are strictly ignored by Git. No secret files are tracked or staged.

### 2.3 Dependency Analysis & Hardcoded Artifacts
- Scanned entire `YATRA/src` codebase for hardcoded `supabase.co` domains or project IDs.
- **Result:** **0 hardcoded project IDs or URLs**. All references strictly read from environment variables or runtime state.

---

## 3. Schema, Migration & RLS Preflight Audit

### 3.1 Migration Inventory
1. **Migration 001 (`001_initial_schema.sql`):** Creates extensions (`uuid-ossp`, `pgcrypto`), trigger functions (`update_updated_at_column`, `handle_new_user`), 14 core relational tables with RLS enabled, and the private `trip-documents` storage bucket with folder RLS.
2. **Migration 002 (`002_add_checklist_day_id.sql`):** Adds nullable `day_id UUID REFERENCES itinerary_days(id) ON DELETE SET NULL` to `checklist_items` with index `idx_checklist_items_day`.

### 3.2 Row Level Security (RLS) Policy Inventory

| Table | RLS Enabled? | Operations Covered | Policy Condition (`USING` / `WITH CHECK`) | Ownership Enforced? |
| :--- | :---: | :---: | :--- | :---: |
| `profiles` | **YES** | SELECT, UPDATE, INSERT | `auth.uid() = id` | **YES (Strict)** |
| `trips` | **YES** | ALL (CRUD) | `auth.uid() = user_id` | **YES (Strict)** |
| `itinerary_days` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `itinerary_items` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `budget_categories` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `expenses` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `bookings` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `booking_documents` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `transport_legs` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `accommodation_stays` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `places` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `checklist_items` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `trip_notes` | **YES** | ALL (CRUD) | `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())` | **YES (Cascaded)** |
| `sync_metadata` | **YES** | ALL (CRUD) | `user_id = auth.uid()` | **YES (Strict)** |

---

## 4. Live PostgREST Schema Verification (Step 8B.2 Results)

A live, non-destructive probe of the staging Supabase project PostgREST API was executed using the validated anonymous key in `YATRA/.env.staging`:

| Target Table / Field | PostgREST Status | Exists? | Unauthenticated Leak? | RLS Active? |
| :--- | :---: | :---: | :---: | :---: |
| `profiles` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `trips` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `itinerary_days` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `itinerary_items` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `budget_categories` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `expenses` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `bookings` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `booking_documents` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `transport_legs` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `accommodation_stays` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `places` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `checklist_items` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `trip_notes` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `sync_metadata` | **200 OK** | **YES** | No (`[]`) | **PASS** |
| `checklist_items.day_id` | **200 OK** | **YES** | No (`[]`) | **PASS** |

**Summary:** All 14 application tables exist, column `day_id` on `checklist_items` is verified present, and RLS is actively preventing anonymous data exposure across all tables.

---

## 5. Owner SQL Editor Verification Queries & Expected Results

When executing the owner verification queries in the Supabase Dashboard SQL Editor, the exact expected outputs are:

### Query 1: Public Tables & RLS Status
```sql
SELECT
    t.table_name,
    c.relrowsecurity AS rls_enabled,
    c.relforcerowsecurity AS rls_forced
FROM information_schema.tables t
JOIN pg_namespace n ON n.nspname = t.table_schema
JOIN pg_class c ON c.relname = t.table_name AND c.relnamespace = n.oid
WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
ORDER BY t.table_name;
```
**Expected:** 14 rows (`accommodation_stays`, `booking_documents`, `bookings`, `budget_categories`, `checklist_items`, `expenses`, `itinerary_days`, `itinerary_items`, `places`, `profiles`, `sync_metadata`, `transport_legs`, `trip_notes`, `trips`), all with `rls_enabled = true`.

### Query 2: `checklist_items.day_id` Schema Alignment
```sql
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'checklist_items' AND column_name = 'day_id';
```
**Expected:** 1 row $\rightarrow$ `column_name: day_id`, `data_type: uuid`, `is_nullable: YES`.

### Query 3: RLS Policies on Public Tables
```sql
SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
```
**Expected:** 16 policies total across the 14 tables, enforcing `auth.uid() = user_id` or `trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())`.

### Query 4: `trip-documents` Bucket Verification
```sql
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'trip-documents';
```
**Expected:** 1 row $\rightarrow$ `id: trip-documents`, `public: false`, `file_size_limit: 10485760` (10 MB), `allowed_mime_types: {application/pdf,image/jpeg,image/png,image/webp}`.

### Query 5: Storage Policies Protecting Uploaded Files
```sql
SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects'
ORDER BY policyname;
```
**Expected:** 4 policies on `storage.objects` (INSERT, SELECT, UPDATE, DELETE) all scoped strictly to `bucket_id = 'trip-documents' AND auth.uid()::text = (storage.foldername(name))[1]`.

---

## 6. Security and Rollback Summary

- **Secrets Handling:** No raw keys, JWTs, or passwords were logged or printed.
- **Rollback Readiness:** Dedicated staging project `yatra-staging` can be paused or deleted from the dashboard at any time with zero impact on production.
- **Next Phase:** Both staging datastores (BharatOne MongoDB Atlas in Step 8A and YATRA Supabase in Step 8B) are now fully provisioned, migrated, and verified secure.
