import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  JUNE_2026_TRIP_ID,
  JUNE_2026_TRIP,
  JUNE_2026_ITINERARY_DAYS,
  JUNE_2026_PLACES,
} from '@/lib/june-2026-seed';
import { CONFIRMED_TRIP_ID } from '@/lib/db';
import { TripHistoryView } from '@/components/views/TripHistoryView';
import { TripMemoriesView } from '@/components/views/TripMemoriesView';

describe('June 2026 — North & East India Pilgrimage (Completed Historical Trip)', () => {
  it('1. defines unique trip ID, Completed + Historical metadata, and zero fabricated dates/budgets', () => {
    expect(JUNE_2026_TRIP.id).toBe(JUNE_2026_TRIP_ID);
    expect(JUNE_2026_TRIP.id).not.toBe(CONFIRMED_TRIP_ID);
    expect(JUNE_2026_TRIP.title).toBe('June 2026 — North & East India Pilgrimage');
    expect(JUNE_2026_TRIP.status).toBe('completed');
    expect(JUNE_2026_TRIP.tripType).toBe('Legacy / Historical Pilgrimage');
    expect(JUNE_2026_TRIP.targetDuration).toBe('20 Days');
    expect(JUNE_2026_TRIP.startDate).toBe('');
    expect(JUNE_2026_TRIP.endDate).toBe('');
    expect(JUNE_2026_TRIP.totalBudget).toBe(0);
    expect(JUNE_2026_TRIP.coverImage).toBe('');
    expect(JUNE_2026_TRIP.tags).toContain('Historical');
  });

  it('2. creates exactly 20 editable day records (Day 01 – Day 20) without fabricating day-to-destination assignments', () => {
    expect(JUNE_2026_ITINERARY_DAYS).toHaveLength(20);
    expect(JUNE_2026_ITINERARY_DAYS[0].dayNumber).toBe(1);
    expect(JUNE_2026_ITINERARY_DAYS[0].title).toBe('Day 01');
    expect(JUNE_2026_ITINERARY_DAYS[19].dayNumber).toBe(20);
    expect(JUNE_2026_ITINERARY_DAYS[19].title).toBe('Day 20');
    expect(JUNE_2026_ITINERARY_DAYS.every((d) => d.tripId === JUNE_2026_TRIP_ID)).toBe(true);
    expect(JUNE_2026_ITINERARY_DAYS.every((d) => d.date === '' && d.location === '')).toBe(true);
  });

  it('3. includes all 9 known destinations and key temples without fabricated attractions', () => {
    const names = JUNE_2026_PLACES.map((p) => p.name);
    expect(names).toContain('Puri');
    expect(names).toContain('Shree Jagannath Temple, Puri');
    expect(names).toContain('Kolkata');
    expect(names).toContain('Kashi (Varanasi)');
    expect(names).toContain('Kashi Vishwanath Temple');
    expect(names).toContain('Ayodhya');
    expect(names).toContain('Shri Ram Janmabhoomi / Ram Mandir');
    expect(names).toContain('Haridwar');
    expect(names).toContain('Rishikesh');
    expect(names).toContain('Kedarnath');
    expect(names).toContain('Kedarnath Temple');
    expect(names).toContain('Badrinath');
    expect(names).toContain('Badrinath Temple');
    expect(names).toContain('Delhi');
  });

  it('4. renders in TripHistoryView under Completed Trips with Historical badge and Add Trip Cover placeholder', () => {
    const html = renderToStaticMarkup(
      React.createElement(TripHistoryView, {
        trips: [JUNE_2026_TRIP],
        onBack: () => {},
        onSelectTrip: () => {},
        onOpenTripOverview: () => {},
      })
    );
    expect(html).toContain('Completed Trips (1)');
    expect(html).toContain('June 2026 — North &amp; East India Pilgrimage');
    expect(html).toContain('Historical');
    expect(html).toContain('Add Trip Cover');
    expect(html).toContain('June 2026');
  });

  it('5. renders TripMemoriesView empty state for June 2026 ready for future photo/video uploads', () => {
    const html = renderToStaticMarkup(
      React.createElement(TripMemoriesView, {
        trip: JUNE_2026_TRIP,
        days: JUNE_2026_ITINERARY_DAYS,
        places: JUNE_2026_PLACES,
        notes: [],
        onSaveNote: async () => {},
      })
    );
    expect(html).toContain('June 2026 — North &amp; East India Pilgrimage');
    expect(html).toContain('Add First Memory');
  });
});
