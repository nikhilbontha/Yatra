import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChecklistsView } from '@/components/views/ChecklistsView';
import { Trip } from '@/types/trip';

const JYOTIRLINGA_TRIP: Trip = {
  id: '00000000-0000-4000-8000-000000000001',
  title: '2026 Jyotirlinga Yatra',
  origin: 'Hyderabad',
  destination: 'Multiple Jyotirlingas',
  startDate: '2026-11-17',
  endDate: '2026-12-05',
  totalBudget: 10000,
  emergencyReserve: 2000,
  openingCash: 3000,
  isActive: true,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
};

const TAMIL_NADU_TRIP: Trip = {
  id: '00000000-0000-4000-8000-000000000002',
  title: '2026 Tamil Nadu Temple Yatra',
  origin: 'Madurai',
  destination: 'Kanyakumari & Rameshwaram',
  startDate: '2026-12-10',
  endDate: '2026-12-17',
  totalBudget: 15000,
  emergencyReserve: 3000,
  openingCash: 5000,
  isActive: false,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
};

describe('ChecklistsView Redesign & Trip Isolation Verification', () => {
  it('does NOT render 9:41 or 5G mock mobile status bar', () => {
    const html = renderToStaticMarkup(
      React.createElement(ChecklistsView, {
        trip: JYOTIRLINGA_TRIP,
        days: [],
        checklists: [],
        initialScreen: 'overview',
      })
    );

    expect(html).not.toContain('9:41');
    expect(html).not.toContain('5G');
  });

  it('renders Jyotirlinga Yatra with real unticked checklist items and zero auto-ticking', () => {
    const html = renderToStaticMarkup(
      React.createElement(ChecklistsView, {
        trip: JYOTIRLINGA_TRIP,
        days: [],
        checklists: [
          {
            id: 'jyo-real-1',
            tripId: JYOTIRLINGA_TRIP.id,
            title: 'Backpack (40–50L)',
            category: 'Gear',
            isCompleted: false,
            sortOrder: 1,
            createdAt: '2026-10-01T00:00:00Z',
            updatedAt: '2026-10-01T00:00:00Z',
          },
        ],
        initialScreen: 'overview',
      })
    );

    expect(html).toContain('Checklists');
    expect(html).toContain('2026 Jyotirlinga Yatra');
    expect(html).toContain('0%');
    expect(html).toContain('0 Completed');
    expect(html).toContain('1 Pending');
    expect(html).toContain('1 Total Items');
    expect(html).toContain('Backpack (40–50L)');
    expect(html).not.toContain('Veshti / Mundu');
    expect(html).not.toContain('Tamil Nadu');
  });

  it('renders Tamil Nadu Temple Yatra with complete trip isolation and unticked items', () => {
    const html = renderToStaticMarkup(
      React.createElement(ChecklistsView, {
        trip: TAMIL_NADU_TRIP,
        days: [],
        checklists: [
          {
            id: 'tn-real-1',
            tripId: TAMIL_NADU_TRIP.id,
            title: 'Lightweight 25L Daypack',
            category: 'Gear',
            isCompleted: false,
            sortOrder: 1,
            createdAt: '2026-10-01T00:00:00Z',
            updatedAt: '2026-10-01T00:00:00Z',
          },
        ],
        initialScreen: 'overview',
      })
    );

    expect(html).toContain('Checklists');
    expect(html).toContain('2026 Tamil Nadu Temple Yatra');
    expect(html).toContain('0%');
    expect(html).toContain('0 Completed');
    expect(html).toContain('1 Total Items');
    expect(html).toContain('Lightweight 25L Daypack');
    expect(html).not.toContain('Ujjain Bhasma Aarti');
    expect(html).not.toContain('Brass Gangajal');
  });
});
