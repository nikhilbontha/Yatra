# NIKDHARA Community (`/community`) — Free-Tier Implementation Progress

## Global Rules & Constraints
- **100% Free Stack:** Next.js 16 + TypeScript + Tailwind v4 + Supabase Free Tier (Postgres, Auth, Storage, Realtime, RLS, Edge Functions) + MapLibre GL (free OSM-compatible tiles with attribution) + Free STUN WebRTC. Zero paid APIs, zero TURN, zero GIFs/Mux/Stream/payments/ads/live streaming.
- **Static Export / APK Safe:** No Next.js API route dependencies in `/community`; uses direct Supabase client + RLS + Supabase Edge Functions (`CAPACITOR_BUILD=1` compatible).
- **Supabase Free Limits:** Device-side photo compression (~500 KB), video compression + thumbnails, Reels <= 30s & <= 15 MB, max 10 files/post, per-user storage quota, paginated queries, lazy media loading.
- **Strict Media Privacy:** Private accounts, followers-only, and Close Friends media stored exclusively in `community-private-media` (signed URLs only). Converting an account to private migrates existing public media to private storage.
- **Existing Site Safety:** Zero changes or deletions to existing trip planning, Memories, Sync, Backup, or Storage tables.

---

## Phase 1: Foundation
- [x] `supabase/migrations/013_community_v4_foundation.sql`: Tables, indexes, strict RLS policies, `community-public-media` & `community-private-media` buckets, per-user storage quota tracking (tested & non-destructive to existing trip tables).
- [x] Design system & `/community` shell (`src/app/community/layout.tsx`): Light & Dark mode, NIKDHARA branding, mobile bottom bar (`Home`, `Explore`, `Create`, `Trips`, `Profile`), mobile top bar (`Logo`, `Reels`, `Notifications`, `Inbox`), desktop 3-column layout.
- [x] Foundation routes (`src/app/community/page.tsx`, `error.tsx`, `not-found.tsx`) + loading/empty/error states + static-export build check.

## Phase 2: Login & Traveller Onboarding
- [x] Email + Google Auth reuse (`auth.ts`), email verification, forgot/reset password, stay logged in, logout, logout everywhere, multi-account switching.
- [x] Onboarding: unique username availability check, photo with crop, bio, DOB (minimum age check), home city, languages (`en`/`hi`/`bn`), travel style, budget range, interests, terms acceptance.

## Phase 3: Traveller Profile & Follow System
- [x] Public & private accounts, follow/unfollow, follow requests (accept/reject/cancel), remove follower, searchable followers/following lists.
- [x] Profile tabs (`Posts`, `Reels`, `Trips`, `Map`, `Tagged`, owner-only `Saved`), Travel Passport (visited states/badges), wishlist, edit/share profile, QR code.
- [x] Block, restrict, mute, report (blocked users isolated everywhere); public->private media migration helper.

## Phase 4: Places & Destination Hubs
- [x] `/community/place?id=...`: Photos, reels, MapLibre map (free tiles + attribution), best season, how to reach, costs/permits/rules, reviews, Q&A, matching NIKDHARA trips with `View trip` button.
- [x] Source & last-updated attribution on all facts; follow places, wishlist, suggest corrections.

## Phase 5: Create & Home Feed
- [x] Up to 10 photos/videos (~500 KB photo compression, <=30s/15MB video), reorder, crop (`1:1`, `4:5`, `16:9`), rotate, filters/adjustments, caption/`#hashtags`/`@mentions`, location, people/trip tags, alt text, audience (`public`/`followers`/`close_friends`), drafts, schedule, edit, archive, pin, 30-day soft-delete recovery.
- [x] Following / For You / Favourites feeds, pull-to-refresh, infinite scroll (paginated), like + double-tap, threaded comments + likes + pin + offensive-word filter, save to trip collections, single post view (`/community/post`).

## Phase 6: Stories & Reels
- [x] 24h photo/video stories, seen/unseen rings, tap/hold/swipe viewer, text/drawing/stickers/place/poll/question/quiz/countdown, Close Friends, hide from users, archive & Highlights.
- [x] Vertical swipe Reels player (<=30s, <=15MB), autoplay/mute/preload, trim/speed/cover/captions, original or royalty-free audio, view counts, device-side compression.

## Phase 7: Explore & Search
- [x] Search travellers, places, trips, hashtags, captions, recent searches.
- [x] Filters (destination, month, budget, duration, travel style), Explore grid, interactive MapLibre map, hashtag/location/audio pages, explainable ranking formula.

## Phase 8: Trip Planner Integration
- [x] Link posts/reels to NIKDHARA trips, copy public itinerary, add place from any post/reel to a trip, offline itinerary view.

## Phase 9: Travel Groups & Q&A
- [x] Public/private travel groups, rules & admins, meetups/events with RSVP, destination Q&A with best answer, place reviews with anti-fake/report checks, opt-in adult-only Travel Buddy board.

## Phase 10: Inbox & Free STUN Calls
- [x] Realtime 1:1 & group DMs, message requests, trip group chats, photos/videos/voice notes/shared posts, typing/online/seen toggles, reply/react/forward/unsend/disappearing messages.
- [x] WebRTC audio & video calls using **free STUN only** (no TURN), with clear fallback message if NAT/firewall blocks peer-to-peer connection.

## Phase 11: Notifications
- [x] Likes, comments, replies, follows, requests, mentions, tags, story activity, messages, calls, admin notices; grouped read/unread, deep-linking, quiet hours & push/email controls.

## Phase 12: Settings & Privacy
- [x] Password, 2FA, active sessions, privacy controls (posts, map, trips, DMs, tags), hidden words filter, saved/archive/recently deleted, data saver, theme, language (`en`/`hi`/`bn`), manual JSON + media export, deactivate/delete account.

## Phase 13: Creator Tools
- [x] Creator insights (reach, views, engagement, follower growth), verified local guide requests (paid features like payments/live/ads hidden per Free-only rules).

## Phase 14: Admin & Safety
- [x] `/community/admin`: Users/posts/reports dashboard, Supabase Free storage & bandwidth usage warnings, manual DB/media export tool, report queue, warnings/suspensions/bans/appeals, rate limits, banned words, audit log, Terms/Privacy/Guidelines/Grievance Officer.

## Phase 15: Final Testing & Launch
- [x] Two-account browser E2E tests (small phone, tablet, desktop), RLS & private media URL security tests, slow/offline tests, query/media optimization, staging -> production deploy & maintenance guide.
