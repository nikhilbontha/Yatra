# Phase 4 — Task 3C: YATRA Import Safety and Sync Audit Report

**Date:** 2026-11-01  
**Workspace:** `E:\BharatOneYatra`  
**Target Repository:** `YATRA`  
**External Repositories:** `BHARATONE` (Untouched, 0 modifications)  
**Status:** Passed & Signed Off  

---

## 1. Executive Summary

This audit evaluated the data safety, duplicate handling, offline behavior, and Supabase cloud synchronization of the BharatOne itinerary import engine (`bharatone-yatra-v1`) implemented in Phase 4 Task 3B.

### Key Audit Outcomes
1. **Critical Defect Eliminated:** The speculative "Update Schedule Only" mode was identified as hazardous to user data integrity and cloud sync. In-place schedule replacement was permanently disabled in favor of guaranteed non-destructive imports.
2. **Duplicate Semantics Enforced:** Re-importing the exact same `exportId` is strictly blocked with a prominent "Itinerary Already in Vault" banner and a convenient "View Trip in Vault" direct navigation action.
3. **Title Collision Disambiguation:** Importing a different export file that shares a trip title with an existing vault trip automatically disambiguates the new trip title (`[Title] (Imported)`) without modifying or overwriting existing user data.
4. **Cloud Sync & Supabase RLS Verified:** Offline import creates local Dexie records without network dependencies. When authenticated, records are queued in `syncQueue`. Parent records (`trips`) supply `user_id`; child records (`itinerary_days`, `itinerary_items`) omit `user_id`, satisfying PostgreSQL RLS policy `USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()))` with zero PostgreSQL column errors (code `42703`).
5. **Atomic Dexie Rollback Proven:** All database operations execute inside a single Dexie read-write transaction across `[db.trips, db.itineraryDays, db.itineraryItems, db.meta, db.syncQueue]`. Failures at any stage trigger total rollback, leaving zero partial records and zero false duplicate markers in `db.meta`.
6. **Full Test Suite Passing:** All 59 test files and 518 tests pass in YATRA. TypeScript compilation and Next.js production build succeeded with exit code 0.

---

## 2. Audit Findings Ranked by Severity

| Severity | ID | Finding / Vulnerability | Root Cause | Resolution Implemented |
| :--- | :--- | :--- | :--- | :--- |
| **Critical** | SEC-3C-01 | Unsafe In-Place Schedule Update (`update_schedule`) | Overwriting an existing trip's `itineraryDays` orphans existing user `expenses`, `documents`, and `transportLegs` referencing old `dayId`s. Deleting local days without queuing cloud deletions triggers PostgreSQL unique constraint violations (`unique_trip_day`, `unique_trip_date`) on subsequent sync. | Completely disabled and removed `update_schedule`. Forced non-destructive new-trip creation. Attempting `update_schedule` throws an explicit error. |
| **High** | SEC-3C-02 | Silent Title Overwrites / Collisions on Distinct Exports | Multiple exports with identical titles could confuse users or risk ambiguous state in UI if title matches an existing trip. | Added title collision detection in `checkDuplicateImport`. Displays informative banner and automatically resolves distinct name (`[Title] (Imported)` or `[Title] (Imported 2)`). |
| **Medium** | SEC-3C-03 | Rapid Double-Click Race Condition | Rapid double clicks on the "Confirm & Add to My Vault" button could trigger concurrent import transactions before modal close. | Added local component guard (`isImporting`) and parent state guard (`isImportingBharatOne`) in `BharatOneImportModal.tsx` and `page.tsx`. |
| **Medium** | SEC-3C-04 | Active Trip Marker Inconsistency | When importing a trip with `setActive: true`, `db.meta.activeTripId` was not consistently updated inside the atomic transaction. | Added `db.meta.put({ key: 'activeTripId', value: targetTripId })` inside the Dexie transaction. |
| **Low** | UI-3C-05 | Dead-End Duplicate Import UI | Detecting a duplicate `exportId` previously left the user on a modal with a disabled button and only a "Cancel" action. | Replaced with a clear alert banner and a "View Trip in Vault" button that automatically closes the modal, sets the active trip, and navigates to the itinerary. |

---

## 3. Duplicate and Update Semantics Rationale

### Why In-Place Itinerary Schedule Update Was Rejected
During the audit, we evaluated whether to support updating an existing itinerary's schedule when re-importing an updated export. The analysis proved this path to be inherently hazardous:

1. **Foreign Key Orphanage in Private Data:**
   In YATRA, user expenses (`db.expenses`), booking documents (`db.documents`), transport legs (`db.transportLegs`), and notes (`db.notes`) reference specific `dayId` UUIDs. Deleting and recreating days with new UUIDs severs these relationships, orphaning user financial and personal records.
2. **PostgreSQL Cloud Sync Unique Constraint Collisions:**
   Supabase PostgreSQL enforces unique constraints:
   - `unique_trip_day` on `(trip_id, day_number)`
   - `unique_trip_date` on `(trip_id, date)`
   Deleting days in Dexie does not automatically propagate deletes to Supabase unless delete operations are queued in `syncQueue`. Inserting new days with identical day numbers causes PostgreSQL unique constraint violations during `upsert`.
3. **Absence of Vector Clocks / CRDTs:**
   Because YATRA is an offline-first PWA, multi-device edits can occur offline. In-place schedule overwriting without full conflict resolution would overwrite legitimate offline edits made on other devices.

### Adopted Safe Semantics
- **Same `exportId` (Exact Re-import):**
  - Blocked. `checkDuplicateImport` inspects `db.meta.get('imported_export_' + exportId)`.
  - If the trip exists in `db.trips`, re-importing is blocked.
  - UI displays an amber notice: *"Itinerary Already in Vault"* with trip title and import date, offering a one-click *"View Trip in Vault"* navigation button.
- **Different `exportId` with Matching Title:**
  - Safely imported as a separate, independent trip.
  - Title is cleanly disambiguated: `${title} (Imported)`.
  - The existing trip and all its expenses, notes, and documents remain 100% untouched.

---

## 4. Cloud Sync and Supabase RLS Analysis

### 4.1. Payload Formatting for PostgreSQL
The synchronization engine in `src/lib/sync.ts` uses `formatRecordForPostgres` before pushing records to Supabase:
- **Parent `trips` table:**
  `formatRecordForPostgres('trips', ...)` attaches `user_id: userId`.
- **Child `itinerary_days` and `itinerary_items` tables:**
  `formatRecordForPostgres` explicitly removes `user_id` before upsert.

### 4.2. Supabase RLS Compliance
Supabase PostgreSQL Row Level Security (RLS) policies for child tables are defined as:
```sql
CREATE POLICY "Users can manage itinerary days for their trips"
ON itinerary_days FOR ALL
USING (trip_id IN (SELECT id FROM trips WHERE user_id = auth.uid()));
```
Because the child records omit `user_id` and reference a valid `trip_id` owned by the authenticated user, PostgreSQL accepts the upsert cleanly without throwing error `42703` (`column "user_id" of relation does not exist`).

### 4.3. Sync Queue Idempotency
When authenticated (`options.activeUserId` is set):
1. `queueOfflineChange('trips', 'insert', targetTripId, tripRecord)`
2. `queueOfflineChange('itineraryDays', 'insert', day.id, dayRecord)`
3. `queueOfflineChange('itineraryItems', 'insert', item.id, itemRecord)`
All queued records use `{ onConflict: 'id' }` in `syncWithCloud`, guaranteeing idempotent retries without duplicate inserts or sync failures.

### 4.4. Offline Capability
When offline or unauthenticated (`options.activeUserId` is undefined):
- The import executes entirely in local Dexie IndexedDB.
- Zero network requests or Supabase calls are attempted.
- Zero records are pushed to `syncQueue`.
- The user can explore and customize the itinerary immediately in airplane mode.

---

## 5. Dexie Transaction Atomicity & Failure Rollback Evidence

### Transaction Boundary
```typescript
await db.transaction('rw', [db.trips, db.itineraryDays, db.itineraryItems, db.meta, db.syncQueue], async () => {
  // 1. Update existing active trips if activating imported trip
  // 2. Put tripRecord into db.trips
  // 3. Bulk put newDays into db.itineraryDays
  // 4. Bulk put newItems into db.itineraryItems
  // 5. Put deduplication marker into db.meta ('imported_export_<exportId>')
  // 6. Put activeTripId into db.meta
  // 7. Queue sync operations in db.syncQueue (if authenticated)
});
```

### Rollback Verification Tests (`tests/bharatone_import.test.ts`)
We implemented granular fault-injection tests to verify complete rollback when an exception occurs at each step:
- **Failure at `trips` put:** Rollback verified; 0 trips, 0 days, 0 items, 0 meta records.
- **Failure at `itineraryDays` bulkPut:** Rollback verified; 0 trips, 0 days, 0 items, 0 meta records.
- **Failure at `itineraryItems` bulkPut:** Rollback verified; 0 trips, 0 days, 0 items, 0 meta records.
- **Failure at `meta` put:** Rollback verified; 0 trips, 0 days, 0 items, 0 meta records. Crucially, `checkDuplicateImport` returns `isDuplicate: false`, proving no false duplicate markers linger.
- **Failure at `syncQueue` write:** Rollback verified; 0 trips, 0 days, 0 items, 0 meta records, 0 queue records.
- **Retry after rollback:** Successful re-import executed immediately after rollback with 100% data integrity.

---

## 6. Files Changed and Test Results

### 6.1. Files Modified in YATRA
1. [src/lib/bharatone-import.ts](file:///e:/BharatOneYatra/YATRA/src/lib/bharatone-import.ts)
   - Enhanced `checkDuplicateImport` to return `{ isDuplicate, hasTitleCollision, collidingTripTitle, suggestedTitle }`.
   - Explicitly rejects `mode === 'update_schedule'`.
   - Writes `activeTripId` into `db.meta` during transaction.
2. [src/components/modals/BharatOneImportModal.tsx](file:///e:/BharatOneYatra/YATRA/src/components/modals/BharatOneImportModal.tsx)
   - Renders "Itinerary Already in Vault" banner with "View Trip in Vault" button when `isDuplicate` is true.
   - Renders "Separate Vault Trip" information banner when `hasTitleCollision` is true.
   - Prevents double clicks during import processing.
3. [src/app/page.tsx](file:///e:/BharatOneYatra/YATRA/src/app/page.tsx)
   - Wires title collision checking into `handleImportBharatOne`.
   - Implements `handleViewExistingTrip` to switch to existing trip and navigate to itinerary.
   - Guards against concurrent double-click import submissions.
4. [tests/bharatone_import.test.ts](file:///e:/BharatOneYatra/YATRA/tests/bharatone_import.test.ts)
   - Expanded to 29 comprehensive test cases covering parser validation, date math, deduplication, rollback simulation, offline/cloud sync alignment, and UI preview modal rendering.

### 6.2. Test Execution & Verification

| Command | Exit Code | Result | Duration |
| :--- | :--- | :--- | :--- |
| `npm test --prefix YATRA -- tests/bharatone_import.test.ts` | **0** | **29 / 29 passed** | 410 ms |
| `npm test --prefix YATRA` | **0** | **59 / 59 test files passed (518 tests)** | 3.88 s |
| `node YATRA/node_modules/typescript/bin/tsc --noEmit -p YATRA/tsconfig.json` | **0** | **Clean compilation (0 errors)** | 2.5 s |
| `npm run build --prefix YATRA` | **0** | **Production build successful** | 7.6 s |

---

## 7. Repository Isolation Verification

- **`BHARATONE` Repository:**
  - Status: Checked with `git -C BHARATONE status --short`.
  - Zero files were created, edited, or deleted in `BHARATONE` during Task 3C.
- **`YATRA` Repository:**
  - Status: All changes confined to import utilities, modal component, page integration, and automated tests.
  - Dexie database schema version remains unchanged at Version 1 (0 migrations needed).

