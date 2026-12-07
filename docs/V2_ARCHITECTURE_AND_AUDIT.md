# NIKDHARA V2.0 — Complete Architecture, Audit & Implementation Tracker

## 1. V1.0 Audit & Preservation
- **Preserved Branch / Tag**: `v1.0-personal` (`dd8434b`) — untouched single-user temple pilgrimage build.
- **V2.0 Branch**: `v2.0-dev` — active multi-user, all-India transformation.
- **Unified Codebase**: Single Next.js `16.4.3` + React + Tailwind + Capacitor `8.x` codebase serving Localhost, Live Web, and Android APK (`out/` synced to `android/app/src/main/assets/public/`).

## 2. Three-Layer Data Architecture
1. **Application Database (Supabase PostgreSQL + RLS + Dexie Offline Cache)**:
   - `profiles`, `user_preferences`, `trips`, `itinerary_days`, `itinerary_items`, `budget_categories`, `expenses`, `bookings`, `booking_documents`, `transport_legs`, `accommodation_stays`, `places`, `checklist_items`, `trip_notes`, `community_*`, `travel_groups`, `group_*`.
2. **Encrypted Private Storage (Client-Side AES-256-GCM + Private Object Storage)**:
   - `nikdhara-private-media/{userId}/{tripId}/{noteId}.enc` + `encrypted_media_objects` metadata. Keys derived client-side via PBKDF2-SHA256 (`100,000` iterations); never stored in plaintext on backend. Optional user-authorized Google Drive OAuth backup (`gdrive-vault.ts`).
3. **Public India Travel Database (`src/lib/atlas-data.ts`, `src/data/india-states.json`, `src/data/categories-registry.ts`)**:
   - All 28 States & 8 Union Territories imported from `BHARATONE`, with verified lat/lng coordinates, categories, best visiting seasons, and MapLibre GL JS 3D terrain rendering.

## 3. UI & Design System Preservation
- **Primary Forest Green**: `#0B3528` / `#0F5B44`
- **Warm Cream Canvas**: `#FAF6ED` / `#FAF5EA`
- **Sacred Gold Accent**: `#D4AF37` / `#E6D9C2`
- Applied consistently across Auth, Onboarding, Explore India, 3D Map, Memories, Groups, AI Assistant, Safety, Travel Life, and Admin views.

## 4. Security & Privacy Controls
- Supabase Row Level Security (`auth.uid() = user_id`) on all user tables and private storage buckets.
- Per-user local storage scoping (`nikdhara_u_<userId>_...`) and trip scoping (`user-isolation.ts`).
- Non-destructive sign-out preserving local offline records.
- Strict separation between Private E2EE Memories, Private Travel Groups, and Public Community Posts.

## 5. Scalability Targets & Honesty Note
- **Architecture Targets**: 1,000,000 registered users / 500,000 concurrent sessions.
- **Client & Schema Readiness**: Composite indexes (`003`, `004`), paginated slices (`paginateSlice`), bounded LRU cache (`BoundedLruCache`), debounced sync (`createDebouncedRunner`).
- **Infrastructure Requirement**: Sustained 500k concurrent load requires horizontally scaled cloud PostgreSQL read replicas, PgBouncer pooling, Redis caching, CDN edge caching, and progressive k6/Artillery distributed load testing against deployed production clusters.
