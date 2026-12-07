import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlacesView } from '@/components/views/PlacesView';
import { Trip, ItineraryDay, Place } from '@/types/trip';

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

describe('PlacesView Redesign & Trip Isolation Verification', () => {
  it('does NOT render 9:41 or 5G mock mobile status bar', () => {
    const html = renderToStaticMarkup(
      React.createElement(PlacesView, {
        trip: JYOTIRLINGA_TRIP,
        days: [],
        places: [],
        initialScreen: 'overview',
      })
    );

    expect(html).not.toContain('9:41');
    expect(html).not.toContain('5G');
  });

  it('renders Jyotirlinga Yatra with correct isolated places, stats, and highlight card', () => {
    const html = renderToStaticMarkup(
      React.createElement(PlacesView, {
        trip: JYOTIRLINGA_TRIP,
        days: [],
        places: [],
        initialScreen: 'overview',
      })
    );

    // Trip header
    expect(html).toContain('2026 Jyotirlinga Yatra');
    expect(html).toContain('17 Nov – 5 Dec 2026 | 19 Days | 19 Places');

    // Sub tabs
    expect(html).toContain('All Places (19)');
    expect(html).toContain('Jyotirlingas (12)');
    expect(html).toContain('Temples (5)');
    expect(html).toContain('Sightseeing (6)');

    // Stat cards
    expect(html).toContain('19');
    expect(html).toContain('Total Places');
    expect(html).toContain('12');
    expect(html).toContain('Jyotirlingas');
    expect(html).toContain('5');
    expect(html).toContain('Other Temples');
    expect(html).toContain('6');
    expect(html).toContain('Sightseeing');

    // Highlight card
    expect(html).toContain('Grishneshwar Jyotirlinga');
    expect(html).toContain('Verul, Chhatrapati Sambhajinagar, Maharashtra');
    expect(html).toContain('Day 3');
    expect(html).toContain('32 Photos');
    expect(html).toContain('View Details');
    expect(html).toContain('Get Directions');
    expect(html).toContain('Add to Plan');

    // Grid places
    expect(html).toContain('Shirdi');
    expect(html).toContain('Ellora Caves');
    expect(html).toContain('Trimbakeshwar');
    expect(html).toContain('Bhimashankar');
    expect(html).toContain('Lonavala');
    expect(html).toContain('Dwarka');
    expect(html).toContain('Somnath');
    expect(html).toContain('Ujjain');

    // Quick action buttons
    expect(html).toContain('Route on Map');
    expect(html).toContain('Places Checklist');
    expect(html).toContain('Visited Places');
    expect(html).toContain('Favourites');

    // STRICT ISOLATION: No Tamil Nadu places in Jyotirlinga trip
    expect(html).not.toContain('Meenakshi Amman Temple');
    expect(html).not.toContain('Thirumalai Nayakkar Mahal');
    expect(html).not.toContain('Vivekananda Rock Memorial');
    expect(html).not.toContain('Agni Theertham');
  });

  it('renders Tamil Nadu Temple Yatra with complete trip isolation', () => {
    const html = renderToStaticMarkup(
      React.createElement(PlacesView, {
        trip: TAMIL_NADU_TRIP,
        days: [],
        places: [],
        initialScreen: 'overview',
      })
    );

    // Trip header
    expect(html).toContain('2026 Tamil Nadu Temple Yatra');
    expect(html).toContain('10 Dec – 17 Dec 2026 | 8 Days | 12 Places');

    // Sub tabs
    expect(html).toContain('All Places (12)');
    expect(html).toContain('Jyotirlingas (0)');
    expect(html).toContain('Temples (9)');
    expect(html).toContain('Sightseeing (3)');

    // Stat cards
    expect(html).toContain('12');
    expect(html).toContain('Total Places');
    expect(html).toContain('9');
    expect(html).toContain('Other Temples');
    expect(html).toContain('3');
    expect(html).toContain('Sightseeing');

    // Highlight card
    expect(html).toContain('Meenakshi Amman Temple');
    expect(html).toContain('Madurai, Tamil Nadu');

    // Grid places
    expect(html).toContain('Thirumalai Nayakkar Mahal');
    expect(html).toContain('Ramanathaswamy Temple');
    expect(html).toContain('Agni Theertham');
    expect(html).toContain('Dhanushkodi');
    expect(html).toContain('Vivekananda Rock Memorial');
    expect(html).toContain('Brihadeeswarar Temple');
    expect(html).toContain('Sri Ranganathaswamy Temple');

    // STRICT ISOLATION: Zero Jyotirlinga places leak into Tamil Nadu trip
    expect(html).not.toContain('Grishneshwar Jyotirlinga');
    expect(html).not.toContain('Trimbakeshwar');
    expect(html).not.toContain('Bhimashankar');
    expect(html).not.toContain('Mahakaleshwar');
    expect(html).not.toContain('Omkareshwar');
  });
});
