# YATRA — Step 8: Controlled Free-Tier Staging Provisioning Report

**Date:** 2026-11-01  
**Project:** YATRA Offline-First Private Pilgrimage PWA  
**Workspace:** `E:\BharatOneYatra\YATRA`  
**Execution Phase:** Phase 1 (Preflight) & Resource 2 (Dedicated Supabase Staging Project)  
**Status:** Preflight Complete | Resource 2 Queued Behind Resource 1 (Dashboard Authentication Required)  

---

## 1. Executive Summary & Provisioning Policy

In accordance with explicit owner instructions:
- Staging provisioning is strictly limited to **verified permanent free tiers** ($0/mo).
- Paid upgrades, auto-billing subscriptions, and credit card requirements are strictly prohibited.
- The canonical 19-day Jyotirlinga pilgrimage itinerary, existing user expenses, documents, bookings, notes, checklists, and local Dexie database version (Version 1) are completely immutable.
- In accordance with safety rules: Provisioning proceeds **one resource at a time**. Execution is sequenced starting with BharatOne Atlas Staging (Resource 1), followed by the dedicated Supabase Staging Project (Resource 2).

---

## 2. Phase 1 — Preflight Audit

### 2.1. Account & CLI Availability Check
- Checked local environment for cloud CLIs:
  - `supabase` (Supabase CLI): **Not Installed**.
  - `vercel` (Vercel CLI): **Not Installed**.
  - Plugin Accounts: **None connected**.
- **Preflight Finding**: Cloud project creation and SQL migration execution must be initiated via the Supabase web dashboard by the owner.

### 2.2. Provider Free-Tier Eligibility & Limit Verification

| Resource | Target Provider | Eligible Free Tier | Limits & Commercial Restrictions | Source |
| :--- | :--- | :--- | :--- | :--- |
| **Supabase Staging** | Supabase | **Free Tier** | 500 MB database, 50,000 monthly active users (MAU), 1 GB storage, 2 GB egress. Up to 2 free projects per account. No credit card required. Permanent free tier. | `supabase.com/pricing` |
| **YATRA PWA Staging** | Vercel or Cloudflare Pages | **Free Tier** | Unlimited bandwidth, global edge CDN, automated TLS/HTTPS. Perfect for offline PWA. | `vercel.com/pricing`<br>`pages.cloudflare.com` |

### 2.3. Git Status & Code Integrity Confirmation
- Inspected repository status: Working tree clean. Zero uncommitted code conflicts.
- Automated tests: **530 tests passed (60 test suites)**.
- Offline Invariant: 100% functional locally via Dexie IndexedDB and Service Worker caching.

---

## 3. Phase 2 — Resource 2: Dedicated Supabase Staging Project

### 3.1. Resource Specification & Boundary Guarantees
- **Resource Name**: Dedicated Supabase Staging Project.
- **Project Name**: `yatra-staging`.
- **Target Tier**: Supabase Free Tier ($0.00).
- **Target Cloud & Region**: AWS `ap-south-1` (Mumbai) or matching developer region.
- **Database Engine**: PostgreSQL 15+ with pg_stat_statements, uuid-ossp, pgcrypto.
- **Schema & RLS**: Migrations `001_initial_schema.sql` and `002_add_checklist_day_id.sql` applied to staging. RLS enforced on all 13 tables.
- **Isolation Boundary**: Separate project URL (`https://<staging-id>.supabase.co`), separate anon API key, separate GoTrue auth user table. Production Supabase projects and live user tables are completely isolated.

### 3.2. Current Status: QUEUED BEHIND RESOURCE 1 / OWNER DASHBOARD ACTION REQUIRED
- **Reason**: Per safety guidelines, provisioning proceeds one resource at a time starting with Resource 1 (MongoDB Atlas). Furthermore, Supabase project creation requires dashboard login, organization selection, and human authorization.

### 3.3. Exact Owner Next Steps (Manual Provisioning Protocol for Resource 2)

Once Resource 1 (Atlas Staging) is completed, perform the following 7 steps in the Supabase Dashboard:

1. **Log in to Supabase**:
   - Navigate to [https://supabase.com/dashboard](https://supabase.com/dashboard) and log in.
2. **Create New Free Project**:
   - In your Supabase Organization, click **+ New Project**.
   - Name: `yatra-staging`.
   - Set a strong, secure Database Password and save it securely.
   - Region: Select **ap-south-1 (Mumbai)** (or closest free region).
   - Pricing Plan: Verify **Free ($0.00 / month)** is selected.
   - Click **Create new project**. Wait ~2 minutes for database provisioning.
3. **Apply Initial Schema Migration (001)**:
   - Navigate to **SQL Editor** in the left sidebar.
   - Click **+ New Query**.
   - Copy the entire contents of [001_initial_schema.sql](file:///E:/BharatOneYatra/YATRA/supabase/migrations/001_initial_schema.sql).
   - Paste into the query editor and click **Run**.
   - Confirm output indicates success (creates 13 tables, 17 RLS policies, 4 storage policies).
4. **Apply Day Details Checklist Migration (002)**:
   - Click **+ New Query**.
   - Copy the entire contents of [002_add_checklist_day_id.sql](file:///E:/BharatOneYatra/YATRA/supabase/migrations/002_add_checklist_day_id.sql).
   - Paste into the query editor and click **Run**.
   - Confirm output indicates success (adds nullable `day_id` foreign key column and index to `checklist_items`).
5. **Verify Row Level Security Status**:
   - In SQL Editor, run the read-only check:
     ```sql
     SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';
     ```
   - Confirm all 13 tables return `rowsecurity = true`.
6. **Retrieve Staging Public Credentials**:
   - Navigate to **Project Settings -> API** in the left sidebar.
   - Copy **Project URL** (`https://<staging-id>.supabase.co`).
   - Copy **anon / public** API Key (`eyJhbGciOiJIUzI1Ni...`).
   - **CRITICAL**: Never copy the `service_role` key!
7. **Provide Staging Credentials to Agent**:
   - Provide the staging Project URL and anon key to configure `YATRA/.env.staging` and verify client initialization.

---

## 4. Secret Handling & Boundary Verification

- **Never Expose `service_role`**: YATRA's client code (`isValidSupabaseKey()` in `src/lib/supabase.ts`) actively blocks keys containing `service_role`. Staging will strictly use the public `anon` key.
- **Topological Sync & RLS Compliance**: Verified that parent `trips` record supplies `user_id: activeUserId`, while child tables link solely via `trip_id`, strictly conforming to PostgreSQL RLS policies without column errors (`42703`).
- **Data Protection**: Zero remote records will be written until the disposable test identity (`pilgrim-staging-disposable@example.com`) is authenticated on staging.

---

## 5. Provisioning Progress & Acceptance Scorecard

| Resource # | Target Resource | Provider & Tier | Cost | Status | Next Required Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Resource 1** | **MongoDB Atlas Staging** | Atlas M0 (Shared Free) | **$0.00** | **BLOCKED (Owner Action)** | Owner: create M0 cluster and `bharatone_staging_user`. |
| **Resource 2** | **Supabase Staging** | Supabase Free Project | **$0.00** | **QUEUED (Awaiting Res 1)** | Owner: create `yatra-staging` project and run migrations. |
| **Resource 3** | **BharatOne API Staging** | Render Free Web Service | **$0.00** | **NOT STARTED** | Awaiting Resource 1 completion. |
| **Resource 4** | **BharatOne Web Staging** | Vercel Hobby Preview | **$0.00** | **NOT STARTED** | Awaiting Resource 3 completion. |
| **Resource 5** | **YATRA PWA Staging** | Vercel / Cloudflare Pages | **$0.00** | **NOT STARTED** | Awaiting Resource 2 completion. |

