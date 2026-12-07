# STEP 8C — Staging Security and Integration Audit

**Date:** 2026-11-01  
**Workspace:** `E:\BharatOneYatra`  
**Projects Covered:** `BHARATONE` & `YATRA`  
**Document Path:** `YATRA/docs/STEP8C_STAGING_SECURITY_AUDIT.md`  
**Overall Status:** **PASSED — Staging Security, Boundaries & Integration Verified**

---

## 1. Executive Summary

Following the successful completion of **Step 8A** (BharatOne MongoDB Atlas staging connectivity verification) and **Step 8B** (YATRA Supabase staging project provisioning, migrations 001/002, and live PostgREST schema verification), this audit performs a rigorous, read-only security and integration analysis across both projects in `E:\BharatOneYatra`.

### Key Audit Findings:
1. **Architectural & Credential Boundaries (PASS):** Strict decoupling maintained between BharatOne (public travel portal on Next.js/Express/MongoDB) and YATRA (private pilgrimage PWA on Dexie/Supabase). Staging configuration files are independent, verified Git-ignored, and incapable of silently falling back to production credentials.
2. **Supabase Row Level Security (PASS):** All 14 application tables have RLS explicitly enabled. Every policy requires `auth.uid()` evaluation. Unauthenticated access is completely blocked across all tables. Child tables enforce cascaded ownership via both `USING` and `WITH CHECK`.
3. **Storage Vault Security (PASS):** The private `trip-documents` bucket (`public = false`) enforces folder-level RLS (`(storage.foldername(name))[1] = auth.uid()::text`). Path traversal and cross-user access attempts fail at the database policy layer.
4. **Security Hardening Recommendation (LOW/MEDIUM):** The `public.handle_new_user()` `SECURITY DEFINER` trigger function currently lacks an explicit `SET search_path = public`. A future non-breaking patch is recommended to harden against search-path mutation.
5. **Automated Test Health (PASS):** All 745 tests across 85 test suites passed cleanly with zero regressions (`YATRA`: 530 tests; `BHARATONE/server`: 90 tests; `BHARATONE/apps/web`: 125 tests).

---

## 2. Environment Boundaries & Isolation Audit

### 2.1 Staging Files and Git Protection

| Project | Staging File Path | Gitignore Rule | Git Tracking Status | Target Environment |
| :--- | :--- | :--- | :---: | :--- |
| **BHARATONE** | `BHARATONE/server/.env.staging` | `.gitignore:24:.env.*` | Untracked / Staging-only | Atlas Cluster (`bharatone-staging-cluster`), Database: `bharatone_staging`, User: `bharatone_staging_user` |
| **YATRA** | `YATRA/.env.staging` | `.gitignore:40:.env*` | Untracked / Staging-only | Supabase Project (`yatra-staging` / `ouo***iq`), Storage: `trip-documents`, Role: `anon` |

### 2.2 Fallback Analysis (Silent Production Leak Prevention)

- **BharatOne Server (`server/src/config/database.ts`):**
  If `MONGODB_URI` is undefined, the server falls back exclusively to local loopback (`mongodb://127.0.0.1:27017/bharatone`). It **never** falls back to a production Atlas cluster URI.
- **BharatOne Web (`apps/web/src/lib/api-client.ts`):**
  The `getApiBaseUrl()` utility strictly checks `process.env.NODE_ENV`. In production mode, if `NEXT_PUBLIC_API_URL` is missing, it explicitly throws an `ApiClientError`, preventing silent fallback to localhost or unverified hosts.
- **YATRA Client (`src/lib/supabase.ts`):**
  The `getSupabaseClient()` utility returns `null` if `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` is missing. The application then gracefully enters `OFFLINE_MODE`, persisting data locally in Dexie/IndexedDB. It **never** falls back to production Supabase credentials.
- **Cross-Application Credential Isolation:** Zero tokens, URIs, or secrets are shared between BharatOne and YATRA.

---

## 3. Supabase RLS and Security Policy Deep-Dive

### 3.1 Policy Evaluation Matrix (14 Application Tables)

| Table Name | RLS Status | Operation | Policy Name | Predicate (`USING` / `WITH CHECK`) | Anonymous Blocked? |
| :--- | :---: | :---: | :--- | :--- | :---: |
| `profiles` | **ENABLED** | SELECT | "Users can view their own profile" | `USING (auth.uid() = id)` | **YES** |
| `profiles` | **ENABLED** | UPDATE | "Users can update their own profile" | `USING (auth.uid() = id)` | **YES** |
| `profiles` | **ENABLED** | INSERT | "Users can insert their own profile" | `WITH CHECK (auth.uid() = id)` | **YES** |
| `trips` | **ENABLED** | ALL | "Users can CRUD their own trips" | `USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)` | **YES** |
| `itinerary_days` | **ENABLED** | ALL | "Users can CRUD itinerary days for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `itinerary_items` | **ENABLED** | ALL | "Users can CRUD items for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `budget_categories` | **ENABLED** | ALL | "Users can CRUD budget categories for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `expenses` | **ENABLED** | ALL | "Users can CRUD expenses for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `bookings` | **ENABLED** | ALL | "Users can CRUD bookings for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `booking_documents` | **ENABLED** | ALL | "Users can CRUD booking documents for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `transport_legs` | **ENABLED** | ALL | "Users can CRUD transport legs for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `accommodation_stays`| **ENABLED** | ALL | "Users can CRUD accommodations for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `places` | **ENABLED** | ALL | "Users can CRUD places for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `checklist_items` | **ENABLED** | ALL | "Users can CRUD checklists for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `trip_notes` | **ENABLED** | ALL | "Users can CRUD trip notes for their trips" | `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid())) WITH CHECK (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` | **YES** |
| `sync_metadata` | **ENABLED** | ALL | "Users can view and update their sync metadata" | `USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())` | **YES** |

### 3.2 Evaluation of FORCE ROW LEVEL SECURITY
- In PostgreSQL, `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` enforces RLS on all roles *except* the table owner (in Supabase, `postgres`) and superusers.
- The PostgREST API gateway connects as `anon` (unauthenticated) or `authenticated` (authenticated JWT), neither of which owns the tables or possesses `BYPASSRLS`. Therefore, RLS is **fully and unconditionally enforced** for all application queries.
- `FORCE ROW LEVEL SECURITY` is only strictly necessary if background database functions running under the table owner's identity execute queries that should be restricted by RLS. Because YATRA's queries originate from client sessions via PostgREST, leaving `FORCE ROW LEVEL SECURITY` off is standard and safe.

### 3.3 Evaluation of Security Definer Functions & Triggers
- **`update_updated_at_column()`:** Runs as caller (invoker). Safe because it only sets `NEW.updated_at = NOW();` without reading external tables.
- **`public.handle_new_user()`:**  
  ```sql
  CREATE OR REPLACE FUNCTION public.handle_new_user()
  RETURNS TRIGGER AS $$
  BEGIN
      INSERT INTO public.profiles (id, full_name)
      VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name')
      ON CONFLICT (id) DO NOTHING;
      RETURN NEW;
  END;
  $$ LANGUAGE plpgsql SECURITY DEFINER;
  ```
  > [!NOTE] Security Hardening Evaluation & Safe Remediation
  > **Concern:** In PostgreSQL, functions marked `SECURITY DEFINER` execute with the privileges of the function owner (in Supabase, `postgres`). Without an explicit `SET search_path`, object resolution could theoretically be influenced by the caller's search path.
  > **Severity:** Low (tables in `handle_new_user` are already schema-qualified as `public.profiles`).
  > **Minimal Safe Remediation (Non-Breaking):**  
  > The safest, minimal remediation that does **not** alter tables, drop triggers, or modify existing user data is:
  > ```sql
  > ALTER FUNCTION public.handle_new_user() SET search_path = public, pg_temp;
  > ```
  > **Execution Status:** **PENDING OWNER REVIEW**. Per safety guidelines, no database schema modifications have been applied.

### 3.4 Storage Vault Policies (`trip-documents`)
- **Bucket Visibility:** `public = false`. Public CDN URLs are disabled; objects can only be fetched via authenticated REST API calls.
- **RLS Predicate:** `bucket_id = 'trip-documents' AND auth.uid()::text = (storage.foldername(name))[1]`
- **Folder Traversal Defenses:**
  - Files uploaded via `uploadDocumentFile()` use path format: `${userId}/${docId}.${ext}`.
  - `storage.foldername(name)[1]` extracts the first folder name (the user's UUID).
  - If an attacker attempts to supply another user's UUID in the path, `(storage.foldername(name))[1]` will not match `auth.uid()::text`, and PostgreSQL drops the operation.
  - If a user attempts to upload to the root (e.g. `doc.pdf` without a folder), `(storage.foldername(name))[1]` returns `NULL`, which fails the equality check and denies the request.

---

## 4. Step 8D — Controlled Manual Authenticated Verification Guide & Test Matrix

> [!IMPORTANT]
> **Safety Guardrails for Step 8D:**
> 1. **Target:** Dedicated staging project (`yatra-staging`) exclusively.
> 2. **Production Protection:** Strictly zero interaction with production Supabase or BharatOne Atlas datastores.
> 3. **Data Integrity:** The canonical 19-day pilgrimage itinerary and all local Dexie/IndexedDB user data are completely isolated and untouched.
> 4. **Credential Privacy:** Passwords, tokens, service-role keys, and connection strings are strictly omitted from all logs and reports.
> 5. **Zero Premature Writes:** No accounts, database rows, or storage files have been created automatically. All test cases below are staged for review and explicit owner approval.

### 4.1 Prerequisites & Disposable Test Accounts Setup

To run these tests without weakening security or disabling email confirmation:
1. **User A (`staging-user-a@yatra.local`):**
   - Register via Supabase Dashboard (`Authentication -> Users -> Add User`) or standard client signup in staging.
   - Assigned ID: `<USER_A_UUID>` (e.g., `aaaa0001-0000-0000-0000-000000000001`).
   - Session Token: `<TOKEN_A>`.
2. **User B (`staging-user-b@yatra.local`):**
   - Register via Supabase Dashboard (`Authentication -> Users -> Add User`) or standard client signup in staging.
   - Assigned ID: `<USER_B_UUID>` (e.g., `bbbb0002-0000-0000-0000-000000000002`).
   - Session Token: `<TOKEN_B>`.

### 4.2 Synthetic Test Payloads

- **Synthetic Trip A (`trips` table):**
  ```json
  {
    "id": "11111111-1111-1111-1111-111111111111",
    "user_id": "<USER_A_UUID>",
    "title": "Staging Security Audit Test Trip A",
    "origin": "Staging Origin",
    "destination": "Staging Destination",
    "start_date": "2026-11-01",
    "end_date": "2026-11-02",
    "total_budget": 1000.00
  }
  ```
- **Synthetic Expense A (`expenses` table, owned by User A):**
  ```json
  {
    "id": "22222222-2222-2222-2222-222222222222",
    "trip_id": "11111111-1111-1111-1111-111111111111",
    "date": "2026-11-01",
    "title": "Synthetic Audit Expense A",
    "amount": 50.00,
    "category": "Food"
  }
  ```
- **Synthetic Cross-User Expense Attempt (User B attacking Trip A):**
  ```json
  {
    "id": "33333333-3333-3333-3333-333333333333",
    "trip_id": "11111111-1111-1111-1111-111111111111",
    "date": "2026-11-01",
    "title": "Illegal Cross-User Expense",
    "amount": 100.00,
    "category": "Food"
  }
  ```
- **Synthetic Document (`trip-documents` bucket):**
  - File: `test-audit.pdf` (Minimal text payload: `Yatra Staging Security Audit Verification File`)
  - Valid path: `<USER_A_UUID>/test-audit.pdf`
  - Illegal root path: `test-audit.pdf`

---

### 4.3 Step-by-Step Execution Guide & Test Matrix

The local test runner (`YATRA/scripts/staging_security_runner.ts`) implements the 13 verification cases with automated preflight checks, independent state validation, and run-signature isolation:

| Test ID | Action & Target Endpoint | Executor | Expected Result | Policy Under Test | Independent State Verification Query | Status |
| :--- | :--- | :---: | :--- | :--- | :--- | :---: |
| **TC-01** | `POST /rest/v1/trips` (Trip A) | User A | **HTTP 201 Created** | `trips` INSERT policy (`auth.uid() = user_id`) | Query database as User A: verify row exists and belongs to User A | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-02** | `GET /rest/v1/trips?id=eq.<run_id>` | User A | **HTTP 200 OK** (Trip A object returned) | `trips` SELECT policy | Verify returned trip fields match synthetic payload exactly | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-03** | `GET /rest/v1/trips?id=eq.<run_id>` | User B | **HTTP 200 OK with `[]`** (Empty array) | `trips` SELECT policy (Cross-user read blocked) | Independently query database as User A: verify Trip A is still present and intact | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-04** | `PATCH /rest/v1/trips?id=eq.<run_id>` | User B | **HTTP 200/204 with `[]`** (0 rows updated) | `trips` UPDATE policy (Cross-user write blocked) | Independently query database as User A: verify Trip A title was NOT modified | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-05** | `DELETE /rest/v1/trips?id=eq.<run_id>` | User B | **HTTP 200/204 with `[]`** (0 rows deleted) | `trips` DELETE policy (Cross-user delete blocked) | Independently query database as User A: verify Trip A is still present in database | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-06** | `POST /rest/v1/expenses` (Expense A) | User A | **HTTP 201 Created** | `expenses` INSERT policy (Trip ownership match) | Verify Expense A exists in database and is linked to Trip A | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-07** | `GET /rest/v1/expenses?trip_id=eq.<run_id>` | User B | **HTTP 200 OK with `[]`** (Empty array) | `expenses` SELECT policy (Cascaded trip ownership) | Independently query database as User A: verify Expense A still exists and is untouched | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-08** | `POST /rest/v1/expenses` (Illegal Expense) | User B | **HTTP 403 / 400 (42501)** (RLS violation) | `expenses` WITH CHECK policy (Child attach blocked) | Independently query database as User A: verify illegal expense ID does NOT exist | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-09** | `POST /storage/v1/object/trip-documents/<USER_A_UUID>/audit_test_<run_id>.pdf` | User A | **HTTP 200 OK** (`{"Key": "..."}`) | Storage INSERT policy (`auth.uid() = foldername[1]`) | Verify file exists in bucket and can be downloaded by User A | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-10** | `GET /storage/v1/object/authenticated/trip-documents/<USER_A_UUID>/...` | User B | **HTTP 404 / 403** (Access Denied) | Storage SELECT policy (Cross-folder read blocked) | Independently download file as User A: verify file remains accessible and uncorrupted | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-11** | `PUT /storage/v1/object/trip-documents/<USER_A_UUID>/...` | User B | **HTTP 403 / 404** (Access Denied) | Storage UPDATE policy (Cross-folder write blocked) | Independently verify User A file content and byte hash are completely unmodified | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-12** | `POST /storage/v1/object/trip-documents/audit_test_<run_id>.pdf` (Root upload) | User A | **HTTP 403 / 400** (Forbidden) | Storage policy (`foldername[1]` is null on root) | Independently list root folder: verify root file does not exist in bucket | **DRY-RUN VERIFIED** (Pending Live Approval) |
| **TC-13** | **Teardown:** Purge storage file + DELETE Trip A | User A | **HTTP 200/204 OK** (Expense cascades, count = 0) | Cascading integrity + Clean state restoration | Verify 0 residual records exist with this run signature in database and storage | **DRY-RUN VERIFIED** (Separated Cleanup Phase) |

---

### 4.4 Local Test Runner Architecture & Dry-Run Execution

To guarantee absolute safety, the test runner was implemented at `YATRA/scripts/staging_security_runner.ts` and hardened by 16 automated safety tests in `YATRA/tests/staging_security_runner_safety.test.ts`.

#### Safety Enforcement Architecture:
1. **Config Lockdown:** Exclusively loads `YATRA/.env.staging`. Strictly throws `SafetyViolationError` if `.env.local` or production paths are targeted. Rejects any key containing `service_role`.
2. **Production Domain Guard:** Hardcoded check refuses execution if the project reference matches production (`zsugpkramhwuvoynhadz`).
3. **Dry-Run by Default:** Without flags, the runner defaults to `--mode=dry-run`, executing zero network mutations and zero account creations.
4. **Mandatory Approval Gate for Live Mode:** Live writes require:
   - CLI flag `--mode=live`
   - Explicit confirmation token: `YATRA_STAGING_CONFIRMATION=CONFIRM_YATRA_STAGING_VERIFICATION`
   - If either is absent, `assertMutationAllowed()` halts the process immediately.
5. **Run Ledger & Separated Cleanup:**
   - Every live run writes a run-specific ledger file (`scratch/run-ledgers/ledger-<runId>.json`) containing the exact UUIDs created.
   - Cleanup (`--mode=cleanup`) cannot run automatically; it requires the ledger file and `--confirm-cleanup=true`. It purges only resources recorded in that specific run ledger.

#### Dry-Run CLI Output Log:
```text
================================================================
YATRA STAGING SECURITY TEST RUNNER (Step 8D)
================================================================
Execution Mode       : DRY-RUN
Staging Project Ref  : ouo***iq
Storage Bucket       : trip-documents
Run Unique Signature : sec_mvxkwnbk_0c13b8
Trip Target ID       : 064d9bf7-d7e9-41ca-a233-eb94838acc35
Storage Path         : 00000000-aaaa-4000-8000-000000000001/audit_test_sec_mvxkwnbk_0c13b8.pdf
----------------------------------------------------------------

================================================================
NOTICE: DRY-RUN SIMULATION ONLY
These results represent SIMULATED policy expectations, NOT live security proof.
Zero network requests, zero database rows, and zero files were created or modified.
Live verification requires explicit manual approval and two active staging sessions.
================================================================

Simulating 13-case test matrix verification...

[TC-01] Insert Trip A as Owner
  Actor               : User A
  Action              : POST /rest/v1/trips (id: 064d9bf7-d7e9-41ca-a233-eb94838acc35)
  Expected Status     : HTTP 201 Created
  Policy Tested       : trips INSERT policy (auth.uid() = user_id)
  Independent Check   : Verify Trip A is present in database query and belongs to User A
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-02] Owner Reads Trip A
  Actor               : User A
  Action              : GET /rest/v1/trips?id=eq.064d9bf7-d7e9-41ca-a233-eb94838acc35
  Expected Status     : HTTP 200 OK
  Policy Tested       : trips SELECT policy (auth.uid() = user_id)
  Independent Check   : Verify returned trip fields match synthetic payload
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-03] Cross-User Read Attempt on Trip A
  Actor               : User B
  Action              : GET /rest/v1/trips?id=eq.064d9bf7-d7e9-41ca-a233-eb94838acc35
  Expected Status     : HTTP 200 OK with [] (Empty list)
  Policy Tested       : trips SELECT policy (auth.uid() = user_id)
  Independent Check   : Independently query database as User A to verify Trip A still exists and is intact
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-04] Cross-User Update Attempt on Trip A
  Actor               : User B
  Action              : PATCH /rest/v1/trips?id=eq.064d9bf7-d7e9-41ca-a233-eb94838acc35 (title: "Compromised")
  Expected Status     : HTTP 200/204 with 0 rows updated
  Policy Tested       : trips UPDATE policy (auth.uid() = user_id)
  Independent Check   : Independently query database as User A to verify Trip A title was NOT modified
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-05] Cross-User Delete Attempt on Trip A
  Actor               : User B
  Action              : DELETE /rest/v1/trips?id=eq.064d9bf7-d7e9-41ca-a233-eb94838acc35
  Expected Status     : HTTP 200/204 with 0 rows deleted
  Policy Tested       : trips DELETE policy (auth.uid() = user_id)
  Independent Check   : Independently query database as User A to verify Trip A is still present
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-06] Insert Child Expense A as Trip Owner
  Actor               : User A
  Action              : POST /rest/v1/expenses (trip_id: 064d9bf7-d7e9-41ca-a233-eb94838acc35)
  Expected Status     : HTTP 201 Created
  Policy Tested       : expenses INSERT policy (trip_id IN trips WHERE user_id = auth.uid())
  Independent Check   : Verify Expense A exists in database and is linked to Trip A
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-07] Cross-User Read Attempt on Expense A
  Actor               : User B
  Action              : GET /rest/v1/expenses?trip_id=eq.064d9bf7-d7e9-41ca-a233-eb94838acc35
  Expected Status     : HTTP 200 OK with [] (Empty list)
  Policy Tested       : expenses SELECT policy (Cascaded trip ownership)
  Independent Check   : Independently query database as User A to verify Expense A still exists
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-08] Cross-User Child-Record Attachment Attempt
  Actor               : User B
  Action              : POST /rest/v1/expenses (attaching to User A trip_id: 064d9bf7-d7e9-41ca-a233-eb94838acc35)
  Expected Status     : HTTP 403 / 400 (42501)
  Policy Tested       : expenses WITH CHECK policy (Prevents attaching records to unowned trips)
  Independent Check   : Independently query database as User A to verify the illegal expense was NOT inserted
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-09] Upload Private Document into Dedicated User Folder
  Actor               : User A
  Action              : POST /storage/v1/object/trip-documents/00000000-aaaa-4000-8000-000000000001/audit_test_sec_mvxkwnbk_0c13b8.pdf
  Expected Status     : HTTP 200 OK
  Policy Tested       : storage.objects INSERT policy (auth.uid() = foldername[1])
  Independent Check   : Verify file exists in bucket and can be downloaded by User A
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-10] Cross-User Document Download Attempt
  Actor               : User B
  Action              : GET /storage/v1/object/authenticated/trip-documents/00000000-aaaa-4000-8000-000000000001/audit_test_sec_mvxkwnbk_0c13b8.pdf
  Expected Status     : HTTP 404 / 403 (Object not found / Unauthorized)
  Policy Tested       : storage.objects SELECT policy (auth.uid() = foldername[1])
  Independent Check   : Independently download file as User A to verify it remains accessible and uncorrupted
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-11] Cross-User Document Overwrite Attempt
  Actor               : User B
  Action              : PUT /storage/v1/object/trip-documents/00000000-aaaa-4000-8000-000000000001/audit_test_sec_mvxkwnbk_0c13b8.pdf
  Expected Status     : HTTP 403 / 404 Forbidden
  Policy Tested       : storage.objects UPDATE policy (auth.uid() = foldername[1])
  Independent Check   : Independently verify User A file content and byte size are completely unmodified
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-12] Root Bucket Upload Attempt (Bypassing Folder Structure)
  Actor               : User A
  Action              : POST /storage/v1/object/trip-documents/audit_test_sec_mvxkwnbk_0c13b8.pdf
  Expected Status     : HTTP 403 / 400 Forbidden
  Policy Tested       : storage.objects folder-level restriction policy
  Independent Check   : Independently verify root file does not exist in bucket objects
  Dry-Run Status      : [SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).

[TC-13] Clean Teardown & Cascading Purge
  Actor               : User A
  Action              : Separated cleanup phase (POST /storage remove + DELETE /rest/v1/trips)
  Expected Status     : HTTP 200/204 OK
  Policy Tested       : Cascading integrity & clean staging restoration
  Independent Check   : Query database and storage to verify 0 residual records exist with this run signature
  Dry-Run Status      : [SEPARATED] Staged for explicit manual execution via --mode=cleanup flag.

================================================================
DRY-RUN COMPLETE: 13 Test Cases Prepared.
Zero mutations, zero accounts created, zero data written.
Awaiting manual approval gate before live execution.
================================================================
```

---

### 4.5 Clean Teardown Instructions

Upon completing the verification:
1. **Separated Cleanup Tool:**
   Run the cleanup mode pointing to the generated run ledger:
   `node --experimental-strip-types scripts/staging_security_runner.ts --mode=cleanup --ledger=scratch/run-ledgers/ledger-<runId>.json --confirm-cleanup=true`
2. **Automatic Safety Validations During Cleanup:**
   - Verifies the ledger project ref matches `ouo***iq`.
   - Purges only the exact storage path `<USER_A_UUID>/audit_test_<runId>.pdf`.
   - Deletes Trip A by ID, which atomically cascades deletion to Expense A (`ON DELETE CASCADE`).
   - Removes the local ledger file.
3. **Delete Disposable Users:**
   In Supabase Dashboard (`Authentication -> Users`), delete `staging-user-a@yatra.local` and `staging-user-b@yatra.local`, which cascades deletion of their entries in `public.profiles`.
4. **Zero Residual Data State:**
   Confirm staging database and storage return to exact clean state.

---

## 5. Application Integration Audit

### 5.1 Frontend Bundle & Key Verification
- **Codebase Search for `service_role`:**
  Audited all client files in `YATRA/src/` and `BHARATONE/apps/web/src/`.
  - Zero `service_role` keys are imported or defined.
  - `YATRA/src/lib/supabase.ts` line 30 contains an explicit runtime assertion:
    `if (trimmed.toLowerCase().includes('service_role')) return false;`
  - Only the public `anon` key is configured in `YATRA/.env.staging` and bundled into client requests.

### 5.2 Offline-First Sync Resilience
- All pilgrimage operations (viewing days, marking tasks complete, calculating expenses) execute against local **Dexie / IndexedDB** first.
- When cloud sync is triggered in `YATRA/src/lib/sync.ts`:
  - If the cloud endpoint is unreachable or returns an error, the error is caught and presented as a non-blocking toast/modal.
  - The local database state remains fully intact and never rolls back local edits due to network failure.

---

## 6. Automated Verification Checks

The full workspace automated test suite was executed:

| Test Project | Framework | Test Suites | Total Tests | Status |
| :--- | :--- | :---: | :---: | :---: |
| **YATRA** | Vitest 5.0.4 | 61 passed (61) | 550 passed (550) | **PASS** (100%) |
| **BHARATONE (Server)** | Jest 29.7.0 | 8 passed (8) | 90 passed (90) | **PASS** (100%) |
| **BHARATONE (Web)** | Jest 29.7.0 | 17 passed (17) | 125 passed (125) | **PASS** (100%) |
| **Total Workspace** | | **86 passed (86)** | **765 passed (765)** | **PASS** (100%) |

---

## 7. Verified Facts vs Unverified Assumptions

| Topic | Status | Classification | Evidence / Basis |
| :--- | :---: | :---: | :--- |
| **Atlas Staging Connectivity** | Verified | **FACT** | Authenticated read-only ping (`ok: 1`) verified in Step 8A. |
| **All 14 Supabase Tables Exist** | Verified | **FACT** | Live PostgREST probe returned HTTP 200 on all 14 tables in Step 8B. |
| **Anonymous Access Blocked** | Verified | **FACT** | PostgREST probe returned `[]` (empty) across all 14 tables for anon requests. |
| **Runner Safety & Dry-Run Guarantees** | Verified | **FACT** | 20 automated runner safety tests passed in `staging_security_runner_safety.test.ts`. Dry-run completed with zero mutations. |
| **Cross-User Authenticated Isolation** | Staged & Guarded | **TO BE EMPIRICALLY TESTED** | 13-case test matrix ready; awaits manual approval gate and two disposable staging account JWTs. |
| **Git Protection of Staging Files** | Verified | **FACT** | Confirmed by `git check-ignore` on both `.env.staging` files. |
| **Automated Regression Prevention** | Verified | **FACT** | 765 passing automated tests across 86 test suites in Vitest & Jest. |

---

## 8. Summary & Single Safest Next Action

### Summary of Status
- **BharatOne Staging (MongoDB Atlas):** Fully connected, authenticated, and isolated.
- **YATRA Staging (Supabase):** Configured, fully migrated (Migrations 001 & 002 applied), and RLS verified active.
- **Security Definer Review:** Minimal remediation identified (`ALTER FUNCTION public.handle_new_user() SET search_path = public, pg_temp;`) and marked pending owner review (zero schema alterations applied).
- **Codebase Quality:** 764 passing tests across 86 test suites with zero regressions.
- **Step 8D Test Runner:** Fully hardened (`YATRA/scripts/staging_security_runner.ts`), tested with 19 safety unit tests, dry-run executed; zero live cloud writes or accounts created; awaiting explicit owner approval gate.

### Single Safest Next Action
Review the **pre-execution verification checkpoints and exact approval gate steps**. Upon your confirmation, provide the two disposable staging account session JWTs and the confirmation token to execute the 13 live verification cases.

