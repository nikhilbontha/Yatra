import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ItineraryView } from '@/components/views/ItineraryView';
import { INITIAL_TRIP, INITIAL_DAYS } from '@/lib/seed-data';
import { CONFIRMED_ITINERARY_DAYS } from '@/lib/itinerary-data';
import { Trip, ItineraryDay } from '@/types/trip';
import { TAMIL_NADU_TRIP_ID } from '@/lib/db';

const TAMIL_NADU_TRIP: Trip = {
  id: TAMIL_NADU_TRIP_ID,
  title: '2026 Tamil Nadu Temple Yatra',
  origin: 'Madurai',
  destination: 'Rameswaram & Kanyakumari',
  startDate: '2026-12-10',
  endDate: '2026-12-17',
  totalBudget: 15000,
  emergencyReserve: 3000,
  openingCash: 5000,
  isActive: false,
  createdAt: '2026-11-20T00:00:00.000Z',
  updatedAt: '2026-11-20T00:00:00.000Z',
};

const TAMIL_NADU_DAYS: ItineraryDay[] = [
  {
    id: 'tn-day-1',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 1,
    date: '2026-12-10',
    title: 'Madurai Meenakshi Amman Darshan',
    themeType: 'Temple',
    location: 'Madurai',
    destinationCity: 'Madurai',
    status: 'Planned',
    tasks: [],
    createdAt: '2026-11-20T00:00:00.000Z',
    updatedAt: '2026-11-20T00:00:00.000Z',
  },
];

describe('01 — Itinerary Page Full CRUD & Trip Isolation Verification', () => {
  it('renders Day CRUD, Reorder, Current filter, Search, and Quick Add FAB for Jyotirlinga trip', () => {
    const html = renderToStaticMarkup(
      React.createElement(ItineraryView, {
        trip: INITIAL_TRIP,
        days: CONFIRMED_ITINERARY_DAYS,
        expenses: [],
        selectedDayIndex: 0,
        onSelectDayIndex: () => {},
        onEditDay: () => {},
        onAddTask: () => {},
        onToggleTask: () => {},
        onAddExpenseForDate: () => {},
        onAddDay: () => {},
        onDeleteDay: () => {},
        onReorderDays: () => {},
        onReorderActivities: () => {},
      })
    );

    expect(html).toContain('Add Day');
    expect(html).toContain('Current');
    expect(html).toContain('Search itinerary days, destinations, or notes...');
    expect(html).toContain('Move day up');
    expect(html).toContain('Move day down');
    expect(html).toContain('Delete day');
    expect(html).toContain('aria-label="Quick Add Itinerary Action"');
    expect(html).toContain(INITIAL_TRIP.title);
    expect(html).not.toContain('Madurai Meenakshi Amman Darshan');
  });

  it('strictly isolates Tamil Nadu Itinerary days without leaking Jyotirlinga days', () => {
    const html = renderToStaticMarkup(
      React.createElement(ItineraryView, {
        trip: TAMIL_NADU_TRIP,
        days: TAMIL_NADU_DAYS,
        expenses: [],
        selectedDayIndex: 0,
        onSelectDayIndex: () => {},
        onEditDay: () => {},
        onAddTask: () => {},
        onToggleTask: () => {},
        onAddExpenseForDate: () => {},
      })
    );

    expect(html).toContain('2026 Tamil Nadu Temple Yatra');
    expect(html).toContain('Madurai Meenakshi Amman Darshan');
    expect(html).not.toContain('Shirdi Sai Baba');
    expect(html).not.toContain('Grishneshwar');
  });
});
