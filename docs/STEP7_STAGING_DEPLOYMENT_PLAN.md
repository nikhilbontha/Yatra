# YATRA — Step 7: Staging Deployment Plan & Safe Provisioning Readiness

**Date:** 2026-11-01  
**Project:** YATRA Offline-First Private Pilgrimage PWA  
**Workspace:** `E:\BharatOneYatra\YATRA`  
**Application Topology:** Next.js 16 PWA + Dexie IndexedDB (Local Vault) + Supabase PostgreSQL RLS (Cloud Sync)  
**Status:** Architecture Designed & Locally Verified | Awaiting Owner Approval for Staging Supabase Project  

---

## 1. Executive Summary

This staging deployment plan outlines a secure, zero-cost staging architecture for **YATRA — My Pilgrimage Planner**.

The application has achieved 100% test pass rates across all 530 tests (60 test suites), zero TypeScript compilation errors, clean Next.js 16.4.3 Turbopack static builds, verified PWA Service Worker caching, and strict `service_role` token rejection.

### Key Pre-Deployment Invariants
- **Preservation Invariant**: The canonical 19-day Jyotirlinga pilgrimage itinerary, existing user expenses, documents, bookings, notes, checklists, and local Dexie database version (Version 1) are bundled and strictly immutable.
- **Dedicated Staging Isolation**: Staging will connect exclusively to a dedicated Supabase staging project (`yatra-staging-<id>`). Production Supabase projects and live user tables will **never** be accessed or modified during staging.
- **Zero-Cost Architecture**: Staging utilizes free tiers of Vercel/Cloudflare Pages ($0/mo) and Supabase Free Tier ($0/mo). No resources will be created without explicit owner approval.
- **Contract Compatibility**: Fully verified against the BharatOne `bharatone-yatra-v1` JSON export format with atomic Dexie transactions and duplicate rejection.

---

## 2. Staging Hosting Architecture & Cost Breakdown

```
                   Pilgrim / Staging Tester
                              │
                    HTTPS (Strict PWA Requirement)
                              ▼
            ┌───────────────────────────────────┐
            │   Staging PWA Host (Edge CDN)     │
            │   (Vercel Preview / Cloudflare)   │
            │   Domain: staging-yatra.bharatone │
            │           or *.vercel.app         │
            └─────────────────┬─────────────────┘
                              │
                              ▼
            ┌───────────────────────────────────┐
            │      YATRA Staging PWA Client     │
            │  - Service Worker (public/sw.js)  │
            │  - Dexie IndexedDB Vault          │
            │  - Canonical 19-Day Pilgrimage    │
            └─────────────────┬─────────────────┘
                              │
                              │ Staging Cloud Sync
                              │ (HTTPS / WebSockets)
                              ▼
            ┌───────────────────────────────────┐
            │ Dedicated Supabase Staging        │
            │ Project: yatra-staging-<ref>      │
            │  - Migrations 001 & 002 applied   │
            │  - RLS Active on all 13 tables    │
            │  - GoTrue Auth (Disposable users) │
            └───────────────────────────────────┘
```

### Staging Provider Options & Cost Estimates

| Component | Recommended Staging Provider | Tier & Resources | Estimated Cost | Documented Source & Limits |
| :--- | :--- | :--- | :--- | :--- |
| **YATRA PWA Frontend** | **Vercel** or **Cloudflare Pages** | Static PWA hosting with Edge CDN, automated HTTPS | **$0 / month** | `vercel.com/pricing`<br>`pages.cloudflare.com`<br>Unlimited bandwidth, automated SSL. |
| **Supabase Staging Project** | **Supabase Free Tier** | 500 MB PostgreSQL, 50k MAU, 1 GB storage, GoTrue Auth | **$0 / month** | `supabase.com/pricing`<br>Includes up to 2 free projects per Supabase account. |
| **Total Staging Cost** | — | — | **$0.00 / month** | 100% free isolated staging environment. |

---

## 3. Local Configuration & Secret Isolation Audit

The local configuration was verified to guarantee complete data isolation and client safety:

1. **Privileged Key Rejection**:
   - `src/lib/supabase.ts:25-32`: `isValidSupabaseKey()` actively blocks keys containing `service_role`.
   - Client code only reads public parameters (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
   - Verified by automated tests in `tests/supabase_auth_sync.test.ts`.
2. **Template Sanitization**:
   - `.env.example` contains only generic placeholders (`your-supabase-publishable-key-here`, `your-supabase-anon-key-here`).
   - Live development credentials remain gitignored in `.env.local`.
3. **Dexie & Sync Integrity**:
   - Database schema remains at Version 1 (13 stores).
   - Parent table `trips` supplies `user_id`; child tables link exclusively via `trip_id`, strictly matching PostgreSQL RLS policies without column errors (`42703`).

---

## 4. Required Staging Environment Variables Checklist

> [!CAUTION]
> These variable names must be configured in the staging hosting environment. Values must come from the dedicated Supabase staging project—never from production.

| Variable Name | Required | Staging Value Description / Format | Supplied By |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | **Yes** | Dedicated staging project URL (`https://<staging-id>.supabase.co`) | Owner (Supabase Staging) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Yes** | Dedicated staging anonymous client key (`role: anon`) | Owner (Supabase Staging) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Optional | Modern publishable key alias for staging project | Owner (Supabase Staging) |
| `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET` | Optional | `trip-documents` | Host default |
| `NEXT_PUBLIC_APP_ENV` | Optional | `staging` | Platform Setting |

---

## 5. Ordered Staging Deployment Checklist

### Phase 1: Staging Cloud Provisioning (Owner Action Required)
1. **Create Supabase Staging Project**:
   - Log in to Supabase Dashboard -> **New Project**.
   - Name: `yatra-staging` (Region: `ap-south-1` Mumbai).
   - Save database password securely.
2. **Apply Database Migrations**:
   - In Supabase Staging SQL Editor, execute:
     1. `supabase/migrations/001_initial_schema.sql` (Creates 13 tables, 17 RLS policies, 4 storage policies).
     2. `supabase/migrations/002_add_checklist_day_id.sql` (Adds nullable `day_id` to `checklist_items`).
3. **Verify Staging RLS**:
   - Run read-only verification query:
     ```sql
     SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';
     ```
   - Confirm all 13 tables return `rowsecurity = true`.
4. **Copy Public Credentials**:
   - Copy Project URL and Anon API key from **Project Settings -> API**.

### Phase 2: Staging PWA Deployment
1. **Link Repository to Vercel / Cloudflare Pages**:
   - Framework preset: Next.js.
   - Root directory: `YATRA`.
   - Build Command: `npm run build`.
   - Output Directory: `.next`.
2. **Configure Staging Environment Variables**:
   - Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - Set `NEXT_PUBLIC_APP_ENV=staging`.
3. **Deploy & Verify HTTPS**:
   - Confirm site loads over HTTPS (`https://staging-yatra.bharatoneyatra.com` or `*.vercel.app`).
   - Confirm `public/sw.js` registers successfully in browser DevTools -> Application -> Service Workers.

---

## 6. Staging Acceptance Test Cases

All live acceptance tests remain **BLOCKED** until staging resources are provisioned.

| Test Case | Scenario / Steps | Expected Acceptance Criteria | Current Status |
| :--- | :--- | :--- | :--- |
| **ST-YA-01: Offline PWA & 19 Days** | Open staging PWA on HTTPS, enable Airplane Mode, reload page, navigate all 19 itinerary days. | App shell loads from Service Worker cache. All 19 days render from Dexie storage with zero network requests. | **BLOCKED (No staging deployment)** |
| **ST-YA-02: BharatOne Import Preview** | Open **More -> Import BharatOne Itinerary**, upload `bharatone-yatra-trip-*.json`, click **Import**. | Preview displays title, duration, budget, days; creates new independent trip record in vault. | **BLOCKED (No staging deployment)** |
| **ST-YA-03: Duplicate Import Blocking** | Upload the exact same JSON file a second time. | Importer displays duplicate warning banner and disables import button. | **BLOCKED (No staging deployment)** |
| **ST-YA-04: Disposable Cloud Sync** | In **Settings -> Cloud Sync**, register `pilgrim-staging-disposable@example.com`, create trip `[STAGING-DISPOSABLE-20261101] Audit Run`, add ₹100 expense, click **Sync Now**. | Queue drops to 0; status is `Synced`. Row exists in staging Supabase `trips` and `expenses`. Canonical trip untouched. | **BLOCKED (No staging Supabase)** |
| **ST-YA-05: Private Data Preservation** | Inspect canonical 19-day trip and pre-existing local records after sync. | 100% of pre-existing expenses, documents, bookings, and notes remain identical. | **BLOCKED (No staging Supabase)** |
| **ST-YA-06: Destructive Cleanup** | Delete test trip in YATRA, sync deletion, delete test user in Supabase Staging Auth. | Staging database purged of test records; local vault returns to clean canonical state. | **NOT RUN** |

---

## 7. Rollback & Staging Teardown Procedures

1. **Staging Rollback**:
   - PWA: Roll back deployment to previous commit on Vercel/Cloudflare Pages.
   - Increment `CACHE_NAME` in `public/sw.js` if cache eviction is required.
2. **Staging Teardown**:
   - To clean up or pause staging: pause or delete the staging project in Supabase Dashboard.
   - Delete the staging Vercel project.
   - Zero risk to production records.

---

## 8. Owner Approvals & Action Items

Before staging deployment can commence, the project owner must supply:
- [ ] Approval to create a dedicated free Supabase staging project (`yatra-staging`).
- [ ] Execution of migrations `001` and `002` in the staging project's SQL editor.
- [ ] Selection of staging PWA host (Vercel vs Cloudflare Pages).
- [ ] Staging domain decision (e.g. `staging-yatra.bharatoneyatra.com` vs default `*.vercel.app`).

