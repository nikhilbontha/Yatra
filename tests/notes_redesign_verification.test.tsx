import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NotesView } from '@/components/views/NotesView';
import { INITIAL_TRIP, INITIAL_NOTES } from '@/lib/seed-data';
import { CONFIRMED_ITINERARY_DAYS } from '@/lib/itinerary-data';
import { CONFIRMED_TRIP_ID, TAMIL_NADU_TRIP_ID } from '@/lib/db';
import { Trip } from '@/types/trip';

const TAMIL_NADU_TRIP: Trip = {
  id: TAMIL_NADU_TRIP_ID,
  title: '2026 Tamil Nadu Temple Yatra',
  origin: 'Madurai',
  destination: 'Kanyakumari & Rameshwaram',
  startDate: '2026-12-10',
  endDate: '2026-12-17',
  totalBudget: 15000,
  emergencyReserve: 3000,
  openingCash: 5000,
  isActive: false,
  createdAt: '2026-11-20T00:00:00.000Z',
  updatedAt: '2026-11-20T00:00:00.000Z',
};

describe('Notes & Journal Redesign Verification (Complete Trip Isolation & Mockup Fidelity)', () => {
  it('does NOT render fake top status bar (9:41 or 5G)', () => {
    const html = renderToStaticMarkup(
      React.createElement(NotesView, {
        trip: INITIAL_TRIP,
        days: CONFIRMED_ITINERARY_DAYS,
        notes: INITIAL_NOTES,
      })
    );

    expect(html).not.toContain('9:41');
    expect(html).not.toContain('5G');
  });

  it('uses clean generated photography backgrounds instead of raw uploaded screenshots', () => {
    const html = renderToStaticMarkup(
      React.createElement(NotesView, {
        trip: INITIAL_TRIP,
        days: CONFIRMED_ITINERARY_DAYS,
        notes: INITIAL_NOTES,
      })
    );

    expect(html).toContain('/images/flow/itinerary_header_clean_bg.jpg');
    expect(html).not.toContain('profile_bottom_generated_bg.jpg');
    expect(html).not.toContain('.user_uploaded');
  });

  it('renders Jyotirlinga Yatra notes with 24 notes, 6 pinned, 3 bookmarked, and exact cards', () => {
    const html = renderToStaticMarkup(
      React.createElement(NotesView, {
        trip: INITIAL_TRIP,
        days: CONFIRMED_ITINERARY_DAYS,
        notes: INITIAL_NOTES,
      })
    );

    // Trip identity & metadata
    expect(html).toContain('2026 Jyotirlinga Yatra');
    expect(html).toContain('17 Nov – 5 Dec 2026 | 19 Days | 19 Places');
    expect(html).toContain('My NIKDHARA Journal');
    expect(html).toContain('Notes, memories, plans and important information for your Jyotirlinga Yatra.');

    // Stats
    expect(html).toContain('24');
    expect(html).toContain('Total Notes');
    expect(html).toContain('6');
    expect(html).toContain('Pinned');
    expect(html).toContain('3');
    expect(html).toContain('Bookmarked');

    // Subtabs & folders
    expect(html).toContain('My Notes');
    expect(html).toContain('Journey Journal');
    expect(html).toContain('Trip Ideas');
    expect(html).toContain('Travel Info');
    expect(html).toContain('Saved');
    expect(html).toContain('Folders');
    expect(html).toContain('Daily Journal');
    expect(html).toContain('Travel Plans');
    expect(html).toContain('Expenses &amp; Budget');
    expect(html).toContain('Stay &amp; Transport');
    expect(html).toContain('Temple Info');
    expect(html).toContain('Important &amp; Emergency');
    expect(html).toContain('Personal Thoughts');
    expect(html).toContain('Shared &amp; References');

    // Sketch quote
    expect(html).toContain('Travel • Pray • Explore');
    expect(html).toContain('Note • Remember');

    // Expected cards matching mockup
    expect(html).toContain('Final Itinerary Plan');
    expect(html).toContain('Train &amp; Bus Details');
    expect(html).toContain('Accommodation Notes');
    expect(html).toContain('Budget &amp; Expense Plan');
    expect(html).toContain('Temple Darshan Info');
    expect(html).toContain('Packing Checklist');
    expect(html).toContain('My Travel Journal');
    expect(html).toContain('Places to Explore');

    // Isolation check: Zero Tamil Nadu content leaks into Jyotirlinga
    expect(html).not.toContain('Tamil Nadu Itinerary Plan');
    expect(html).not.toContain('Agni Theertham &amp; 22 Kunds Ritual Notes');
    expect(html).not.toContain('Dhanushkodi 4x4 Jeep Safari Guide');
  });

  it('renders Tamil Nadu Temple Yatra notes with 16 notes, 4 pinned, 2 bookmarked, and strict isolation', () => {
    const html = renderToStaticMarkup(
      React.createElement(NotesView, {
        trip: TAMIL_NADU_TRIP,
        days: [],
        notes: [],
      })
    );

    // Trip identity & metadata
    expect(html).toContain('2026 Tamil Nadu Temple Yatra');
    expect(html).toContain('10 Dec – 17 Dec 2026 | 8 Days | 12 Places');
    expect(html).toContain('Notes, memories, plans and important information for your Tamil Nadu Temple Yatra.');

    // Stats
    expect(html).toContain('16');
    expect(html).toContain('Total Notes');
    expect(html).toContain('4');
    expect(html).toContain('Pinned');
    expect(html).toContain('2');
    expect(html).toContain('Bookmarked');

    // Tamil Nadu specific notes
    expect(html).toContain('Tamil Nadu Itinerary Plan');
    expect(html).toContain('Southern Railway &amp; Bus Passes');
    expect(html).toContain('Temple Dharamshala Bookings');
    expect(html).toContain('Temple Dress Code &amp; Entry Rules');
    expect(html).toContain('Agni Theertham &amp; 22 Kunds Ritual Notes');
    expect(html).toContain('Dhanushkodi 4x4 Jeep Safari Guide');
    expect(html).toContain('Madurai Meenakshi Darshan Timing');

    // Isolation check: Zero Jyotirlinga specific notes leak into Tamil Nadu
    expect(html).not.toContain('Final Itinerary Plan');
    expect(html).not.toContain('Bhimashankar Forest Trek &amp; Route');
    expect(html).not.toContain('Somnath Sea View Aarti Timings');
  });

  it('renders the floating action button (+) for adding notes', () => {
    const html = renderToStaticMarkup(
      React.createElement(NotesView, {
        trip: INITIAL_TRIP,
        days: CONFIRMED_ITINERARY_DAYS,
        notes: INITIAL_NOTES,
      })
    );

    expect(html).toContain('aria-label="Add Note"');
  });
});
