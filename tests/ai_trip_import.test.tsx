import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, beforeEach, vi } from 'vitest';

const { memStore, makeTableMock } = vi.hoisted(() => {
  const memStore: Record<string, any[]> = {
    trips: [],
    itineraryDays: [],
    itineraryItems: [],
    expenses: [],
    transportLegs: [],
    notes: [],
    accommodations: [],
    places: [],
    bookings: [],
    checklists: [],
    documents: [],
    syncQueue: [],
    meta: [],
  };

  const makeTableMock = (name: string) => ({
    async get(id: string) {
      if (name === 'meta') return memStore.meta.find((r) => r.key === id);
      return memStore[name].find((r) => r.id === id);
    },
    async delete(id: string) {
      if (name === 'meta') {
        memStore.meta = memStore.meta.filter((r) => r.key !== id);
        return;
      }
      memStore[name] = memStore[name].filter((r) => r.id !== id);
    },
    where(field: string) {
      return {
        startsWith(prefix: string) {
          return {
            async toArray() {
              return memStore[name].filter((r) => String(r[field] || '').startsWith(prefix));
            },
          };
        },
      };
    },
    async put(row: any) {
      if (name === 'meta') {
        const idx = memStore.meta.findIndex((r) => r.key === row.key);
        if (idx >= 0) memStore.meta[idx] = { ...row };
        else memStore.meta.push({ ...row });
        return row.key;
      }
      const idx = memStore[name].findIndex((r) => r.id === row.id);
      if (idx >= 0) memStore[name][idx] = { ...row };
      else memStore[name].push({ ...row });
      return row.id;
    },
    async bulkPut(rows: any[]) {
      for (const r of rows) await this.put(r);
    },
    async update(id: string, patch: any) {
      const idx = memStore[name].findIndex((r) => r.id === id);
      if (idx >= 0) memStore[name][idx] = { ...memStore[name][idx], ...patch };
    },
    async toArray() {
      return [...memStore[name]];
    },
  });

  return { memStore, makeTableMock };
});

vi.mock('@/lib/db', () => ({
  db: {
    trips: makeTableMock('trips'),
    itineraryDays: makeTableMock('itineraryDays'),
    itineraryItems: makeTableMock('itineraryItems'),
    expenses: makeTableMock('expenses'),
    transportLegs: makeTableMock('transportLegs'),
    notes: makeTableMock('notes'),
    accommodations: makeTableMock('accommodations'),
    places: makeTableMock('places'),
    bookings: makeTableMock('bookings'),
    checklists: makeTableMock('checklists'),
    documents: makeTableMock('documents'),
    syncQueue: makeTableMock('syncQueue'),
    meta: makeTableMock('meta'),
    transaction: async (_mode: string, _tables: any[], fn: () => Promise<void>) => {
      await fn();
    },
  },
  getFullTripData: vi.fn(async () => ({ trip: null, days: [] })),
  queueOfflineChange: vi.fn(async () => {}),
  setActiveTripId: vi.fn(async () => {}),
}));

vi.mock('@/lib/sync', () => ({
  syncWithCloud: vi.fn(async () => ({ status: 'synced', pendingCount: 0, syncedCount: 0, conflicts: [] })),
}));

import {
  computeImportCompleteness,
  createTripFromAiImport,
  deleteTripImport,
  extractTripFromPastedPlan,
  extractTripWithProgress,
  findDuplicateImport,
  listTripImports,
  NikdharaJsonImportError,
  parseAndValidateNikdharaJson,
  saveTripImportDraft,
} from '@/lib/ai-trip-import';
import {
  NIKDHARA_MASTER_PROMPT,
  NIKDHARA_MASTER_PROMPT_VERSION,
} from '@/lib/ai-trip-import-prompt';
import { setActiveUserId } from '@/lib/user-isolation';
import { ExploreNavDrawer } from '@/components/ExploreNavDrawer';
import { AiTripImportView } from '@/components/views/AiTripImportView';

describe('AI Trip Import — Extraction, Integrity, Idempotency & UI', () => {
  beforeEach(() => {
    for (const k of Object.keys(memStore)) {
      memStore[k] = [];
    }
  });

  it('preserves all 15 days and 20 destinations in original order without truncation', () => {
    const dayLines = Array.from({ length: 15 }, (_, i) => {
      const d = i + 1;
      return `Day ${d}: Visit Spot${d}A, Spot${d}B\n- Temple darshan at Spot${d}A`;
    }).join('\n');

    const prompt = `Trip Name: 15-Day Grand Bharat Yatra
Origin: Hyderabad
Destinations: ${Array.from({ length: 20 }, (_, i) => `Place${i + 1}`).join(', ')}
Start Date: 2026-11-01
Total Budget: ₹45,000
${dayLines}`;

    const draft = extractTripFromPastedPlan(prompt);
    expect(draft.days).toHaveLength(15);
    expect(draft.days[0].dayNumber).toBe(1);
    expect(draft.days[14].dayNumber).toBe(15);
    expect(draft.destinations.value.length).toBeGreaterThanOrEqual(20);
    expect(draft.destinations.value[0]).toBe('Place1');
    expect(draft.destinations.value[19]).toBe('Place20');
    expect(draft.budget.totalBudget.value).toBe(45000);
    expect(draft.budget.totalBudget.origin).toBe('explicit');
  });

  it('never fabricates train numbers, arrival times, or confirmed bookings, and preserves stated budget', () => {
    const text = `Budget approximately ₹8,000
Day 1: Take a train to Deoghar
- Reach Panskura on Tuesday`;

    const draft = extractTripFromPastedPlan(text);
    expect(draft.budget.totalBudget.value).toBe(8000);
    expect(draft.transport).toHaveLength(1);
    expect(draft.transport[0].mode).toBe('Train');
    expect(draft.transport[0].serviceNumber).toBeUndefined();
    expect(draft.transport[0].serviceNumberOrigin).toBe('missing');
    expect(draft.transport[0].bookingStatus).toBe('Needs verification');
    expect(draft.days[0].arrivalTime).toBeUndefined();
    expect(draft.missingFields.length).toBeGreaterThan(0);
  });

  it('handles mixed English + Telugu, merges repeated day headers, and flags contradictory dates & budget mismatch', () => {
    const text = `You said: Plan my trip from 2026-12-10 to 2026-12-05
Total Budget: ₹10,000
Transport: ₹5,000
Accommodation: ₹8,000
ChatGPT said: Sure! Here is your plan:
Day 1: Tirupati Darshan
- Morning darshan at Tirumala
Day 1: Tirupati Balaji Temple Darshan
- Evening temple visit
రోజు 2: Srikalahasti
- Rahu Ketu Pooja`;

    const draft = extractTripFromPastedPlan(text);
    expect(draft.days).toHaveLength(2); // Day 1 merged, not duplicated
    expect(draft.warnings.some((w) => w.includes('Contradictory dates'))).toBe(true);
    expect(draft.warnings.some((w) => w.includes('differs from category sum'))).toBe(true);
  });

  it('creates trip, days, transport, stays, and Source Plan idempotently without duplicating on retry', async () => {
    const draft = extractTripFromPastedPlan(`Trip Name: Shirdi Weekend
Origin: Pune
Destinations: Shirdi, Shani Shingnapur
Start Date: 2026-11-10
Total Budget: ₹6,000
Day 1: Pune to Shirdi
- Board Express Train 11041 to Sainagar Shirdi (₹450)
- Stay at Sai Bhakta Niwas Dharamshala (₹800)
Day 2: Shani Shingnapur & Return
- Pack Aadhaar ID`);

    const first = await createTripFromAiImport(draft, { saveSourcePlan: true });
    const second = await createTripFromAiImport(draft, { saveSourcePlan: true });

    expect(first.tripId).toBe(second.tripId);
    expect(memStore.trips).toHaveLength(1);
    expect(memStore.itineraryDays).toHaveLength(2);
    expect(memStore.transportLegs).toHaveLength(1);
    expect(memStore.accommodations).toHaveLength(1);
    expect(memStore.notes.some((n) => n.title.includes('Source Plan'))).toBe(true);
  });

  it('renders Create trip from AI plan as first option in PLAN & TRAVEL and renders AiTripImportView', () => {
    const drawerHtml = renderToStaticMarkup(
      <ExploreNavDrawer
        isOpen={true}
        onClose={() => {}}
        activePage="my-trips"
        onSelectPage={() => {}}
      />
    );
    expect(drawerHtml).toContain('PLAN &amp; TRAVEL');
    expect(drawerHtml).toContain('Create trip from AI plan');
    expect(drawerHtml.indexOf('Create trip from AI plan')).toBeLessThan(drawerHtml.indexOf('Plan a Trip'));

    const viewHtml = renderToStaticMarkup(
      <AiTripImportView onBack={() => {}} onTripCreated={() => {}} />
    );
    expect(viewHtml).toContain('Create Your Trip with AI');
    expect(viewHtml).toContain('NIKDHARA Smart Trip Prompt');
    expect(viewHtml).toContain('COPY SAMPLE PROMPT');
    expect(viewHtml).toContain('OPEN CHATGPT');
    expect(viewHtml).toContain('Paste Your Completed Travel Plan');
    expect(viewHtml).toContain('IMPORT MY TRIP PLAN');
    expect(viewHtml).toContain('What will be created?');
    expect(viewHtml).toContain('Saved Imports &amp; Drafts');
  });

  it('supports 6-stage progress, completeness scoring, Hold vs Archive Later vs Add Trip, and user isolation', async () => {
    setActiveUserId('user-a-test');
    const stages: string[] = [];
    const draft = await extractTripWithProgress(
      `Trip Name: Kashi Spiritual Yatra
Origin: Hyderabad
Destinations: Varanasi, Prayagraj
Start Date: 2026-12-10
Total Budget: ₹18,000
Day 1: Arrival at Varanasi
- Book darshan pass for Kashi Vishwanath`,
      (ev) => stages.push(ev.label),
      0
    );

    expect(stages).toHaveLength(6);
    expect(stages[0]).toBe('Reading your travel plan');
    expect(stages[5]).toBe('Preparing your trip preview');
    expect(draft.bookings.length).toBeGreaterThanOrEqual(1);
    expect(draft.bookings[0].status).toBe('Needs verification');

    const comp = computeImportCompleteness(draft);
    expect(comp.percentage).toBeGreaterThan(0);

    // 1. HOLD does NOT create an active trip
    const held = await saveTripImportDraft(draft, 'held');
    expect(held.status).toBe('held');
    expect(memStore.trips).toHaveLength(0);

    // 2. SAVE FOR ARCHIVE LATER does NOT create an active trip
    const archived = await saveTripImportDraft(draft, 'archived_for_later');
    expect(archived.status).toBe('archived_for_later');
    expect(memStore.trips).toHaveLength(0);

    // Duplicate detection finds saved import
    const dup = await findDuplicateImport(draft);
    expect(dup?.kind).toBe('import');

    // User B cannot see User A's saved imports
    setActiveUserId('user-b-test');
    expect(await listTripImports()).toHaveLength(0);

    // Switch back to User A, ADD TRIP creates 1 active trip & marks import added_to_trip
    setActiveUserId('user-a-test');
    const created = await createTripFromAiImport(draft, { importId: held.id });
    expect(created.counts.bookings).toBe(draft.bookings.length);
    expect(memStore.trips).toHaveLength(1);
    const allA = await listTripImports();
    expect(allA.find((r) => r.id === held.id)?.status).toBe('added_to_trip');

    // Delete archived import works cleanly
    await deleteTripImport(archived.id);
    const afterDelete = await listTripImports();
    expect(afterDelete.some((r) => r.id === archived.id)).toBe(false);
  });

  it('Test B (Incomplete Trip): extracts real origin & 3 destinations without fabricating days, transport, stays, or bookings', () => {
    const draft = extractTripFromPastedPlan(`Starting from Khammam
Visiting: Darjeeling, Gangtok, Kalimpong
Note: Book train tickets early and look for hotels near Mall Road.`);

    expect(draft.origin.value).toBe('Khammam');
    expect(draft.origin.origin).toBe('explicit');
    expect(draft.destinations.value).toEqual(['Darjeeling', 'Gangtok', 'Kalimpong']);
    expect(draft.days).toHaveLength(0); // Never manufactures itinerary days
    expect(draft.transport).toHaveLength(0); // Generic advice is not turned into transport legs
    expect(draft.accommodations).toHaveLength(0); // Generic hotel advice is not a hotel booking
    expect(draft.bookings).toHaveLength(0); // Generic ticket advice is not a booking record
    expect(draft.budget.totalBudget.value).toBe(0);
    expect(draft.budget.totalBudget.origin).toBe('missing');

    const comp = computeImportCompleteness(draft);
    expect(comp.explanation).toContain(`${comp.completeCount} complete, ${comp.partialCount} partial of 9 sections (${comp.percentage}%)`);
  });

  it('Test D (Panskura, Darjeeling & Sikkim plan): extracts real journeys & date-headed days with zero generic placeholders', () => {
    const draft = extractTripFromPastedPlan(`Starting from Khammam
15 Dec 2026: Khammam to Panskura
- Board East Coast Express train from Khammam to Panskura
- Stay at Panskura Railway Lodge
16 Dec 2026: Panskura to New Jalpaiguri and Darjeeling
- Train from Panskura to New Jalpaiguri
17 Dec 2026: Darjeeling sightseeing
- Visit Tiger Hill and Batasia Loop
18 Dec 2026: Darjeeling to Sikkim (Gangtok)
19 Dec 2026: Sikkim local temples and Tsomgo Lake
20 Dec 2026: Return to Kolkata
21 Dec 2026: Kolkata to Khammam`);

    expect(draft.origin.value).toBe('Khammam');
    expect(draft.days).toHaveLength(7);
    expect(draft.days[0].date).toBe('2026-12-15');
    expect(draft.transport.length).toBeGreaterThanOrEqual(2);
    expect(draft.transport.some((t) => t.serviceName === 'East Coast Express')).toBe(true);
    expect(draft.transport.every((t) => !t.fromLocation.includes('check plan') && !t.toLocation.includes('check plan'))).toBe(true);
    expect(draft.transport.every((t) => t.serviceNumberOrigin === 'missing')).toBe(true);
    expect(draft.accommodations.some((s) => s.name.includes('Panskura Railway Lodge'))).toBe(true);
    expect(draft.places.some((p) => p.name.includes('Darjeeling'))).toBe(true);
    expect(draft.places.some((p) => p.name.includes('Kolkata'))).toBe(true);
  });

  it('Smart Trip Prompt: provides identical universal master prompt & strictly validates nikdhara.trip.v1 JSON', () => {
    expect(NIKDHARA_MASTER_PROMPT_VERSION).toBe('nikdhara.trip.v1');
    expect(NIKDHARA_MASTER_PROMPT).toContain('NIKDHARA — UNIVERSAL AI TRAVEL PLANNER');
    expect(NIKDHARA_MASTER_PROMPT).toContain('"schema": "nikdhara.trip.v1"');

    const chatGptResponse = `Here is your personalized plan:
\`\`\`json
{
  "schema": "nikdhara.trip.v1",
  "status": "ready_for_review",
  "trip": {
    "title": "Khammam to Darjeeling & Sikkim",
    "origin_city": "Khammam",
    "final_destination": "Darjeeling",
    "start_date": "2026-12-15",
    "end_date": "2026-12-21",
    "duration_days": 7,
    "traveller_count": 2,
    "travel_type": "Sightseeing",
    "budget_currency": "INR",
    "total_estimated_budget": 24000
  },
  "itinerary": [
    {
      "day_number": 1,
      "date": "2026-12-15",
      "origin": "Khammam",
      "destination": "Panskura",
      "places": ["Panskura"],
      "activities": ["Board East Coast Express"],
      "notes": ["Overnight train"]
    }
  ],
  "destinations": [
    { "name": "Panskura", "state": "West Bengal", "visit_day": 1 },
    { "name": "Darjeeling", "state": "West Bengal", "visit_day": 2 }
  ],
  "transport": [
    {
      "origin": "Khammam",
      "destination": "Panskura",
      "mode": "Train",
      "service_name": "East Coast Express",
      "service_number": null,
      "travel_date": "2026-12-15",
      "booking_status": "not_booked"
    }
  ],
  "accommodation": [],
  "budget": { "currency": "INR", "transport": 6000, "total_estimated": 24000 },
  "bookings": [],
  "checklist": ["Carry Aadhaar ID"],
  "notes": ["Confirm train timings on IRCTC"]
}
\`\`\``;

    const draft = parseAndValidateNikdharaJson(chatGptResponse);
    expect(draft.title.value).toBe('Khammam to Darjeeling & Sikkim');
    expect(draft.origin.value).toBe('Khammam');
    expect(draft.days).toHaveLength(1);
    expect(draft.places.map((p) => p.name)).toEqual(['Panskura', 'Darjeeling']);
    expect(draft.transport).toHaveLength(1);
    expect(draft.transport[0].serviceName).toBe('East Coast Express');
    expect(draft.transport[0].serviceNumber).toBeUndefined();
    expect(draft.accommodations).toHaveLength(0);
    expect(draft.bookings).toHaveLength(0);
    expect(draft.budget.totalBudget.value).toBe(24000);

    // Rejects truncated/malformed JSON
    expect(() => extractTripFromPastedPlan('```json\n{"schema":"nikdhara.trip.v1"')).toThrow(NikdharaJsonImportError);
    // Rejects unsupported schema
    expect(() => extractTripFromPastedPlan('{"schema":"other.v2"}')).toThrow(NikdharaJsonImportError);
    // Rejects blank template schema
    expect(() =>
      extractTripFromPastedPlan(
        '{"schema":"nikdhara.trip.v1","trip":{"title":null},"itinerary":[],"destinations":[],"transport":[],"accommodation":[]}'
      )
    ).toThrow(NikdharaJsonImportError);
  });
});
