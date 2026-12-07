import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MapRouteView } from '@/components/views/MapRouteView';
import { buildTripRouteData } from '@/lib/map-route-intelligence';
import { Trip, ItineraryDay, Place, TransportLeg } from '@/types/trip';

const SAMPLE_TRIP: Trip = {
  id: '00000000-0000-4000-8000-000000000002',
  title: 'Tamil Nadu Temple Yatra 2026',
  origin: 'Khammam',
  destination: 'Rameswaram',
  startDate: '2026-11-27',
  endDate: '2026-12-03',
  totalBudget: 25000,
  emergencyReserve: 3000,
  openingCash: 5000,
  isActive: true,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

const SAMPLE_DAYS: ItineraryDay[] = [
  {
    id: 'tn-day-1',
    tripId: SAMPLE_TRIP.id,
    dayNumber: 1,
    date: '2026-11-27',
    title: 'Departure from Khammam to Chennai',
    originCity: 'Khammam',
    destinationCity: 'Chennai',
    themeType: 'Temple',
    status: 'Planned',
    tasks: [],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'tn-day-2',
    tripId: SAMPLE_TRIP.id,
    dayNumber: 2,
    date: '2026-11-28',
    title: 'Chennai to Srirangam',
    originCity: 'Chennai',
    destinationCity: 'Srirangam',
    themeType: 'Temple',
    status: 'Planned',
    tasks: [],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
];

const SAMPLE_LEGS: TransportLeg[] = [
  {
    id: 'leg-1',
    tripId: SAMPLE_TRIP.id,
    dayId: 'tn-day-1',
    fromLocation: 'Khammam',
    toLocation: 'Chennai Egmore',
    mode: 'Train',
    serviceNumber: '12760',
    trainName: 'Charminar SF Express',
    departureTime: '22:15',
    arrivalTime: '06:55',
    date: '2026-11-27',
    status: 'Confirmed',
    needsVerification: false,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
];

const SAMPLE_PLACES: Place[] = [
  {
    id: 'place-srirangam',
    tripId: SAMPLE_TRIP.id,
    dayId: 'tn-day-2',
    name: 'Sri Ranganathaswamy Temple',
    city: 'Srirangam',
    placeType: 'Temple',
    needsVerification: false,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
];

describe('Map & Route Redesign Verification', () => {
  it('computes real Haversine distances and day-wise route stops from itinerary & transport legs', () => {
    const data = buildTripRouteData({
      days: SAMPLE_DAYS,
      places: SAMPLE_PLACES,
      transportLegs: SAMPLE_LEGS,
      accommodations: [],
    });

    expect(data.dayPlans).toHaveLength(2);
    expect(data.dayPlans[0].fromLabel).toBe('Khammam');
    expect(data.dayPlans[0].toLabel).toBe('Chennai Egmore');
    expect(data.dayPlans[0].hasConfirmedSchedule).toBe(true);
    expect(data.totalDistanceKm).toBeGreaterThan(400);
  });

  it('renders Map & Route UI hierarchy without crashing in SSR', () => {
    const html = renderToStaticMarkup(
      React.createElement(MapRouteView, {
        trip: SAMPLE_TRIP,
        days: SAMPLE_DAYS,
        places: SAMPLE_PLACES,
        transportLegs: SAMPLE_LEGS,
        accommodations: [],
      })
    );

    expect(html).toContain('Map &amp; Route');
    expect(html).toContain('Tamil Nadu Temple Yatra 2026');
    expect(html).toContain('Change Trip');
    expect(html).toContain('Trip Map');
    expect(html).toContain('Day Wise Route');
    expect(html).toContain('Routes &amp; Direction');
    expect(html).toContain('Nearby');
    expect(html).toContain('Day Wise Route Plan');
    expect(html).toContain('Charminar SF Express');
    expect(html).toContain('Quick Actions');
    expect(html).toContain('Get Directions');
    expect(html).toContain('Save Offline');
    expect(html).toContain('Share Route');
  });

  it('strictly isolates stops to the active trip and never leaks other trip records', () => {
    const otherTripPlace: Place = {
      id: 'place-amritsar',
      tripId: '00000000-0000-4000-8000-000000000999',
      dayId: 'tn-day-1',
      name: 'Golden Temple Amritsar',
      city: 'Amritsar',
      placeType: 'Temple',
      needsVerification: false,
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    };
    const html = renderToStaticMarkup(
      React.createElement(MapRouteView, {
        trip: SAMPLE_TRIP,
        days: SAMPLE_DAYS,
        places: [...SAMPLE_PLACES, otherTripPlace],
        transportLegs: SAMPLE_LEGS,
        accommodations: [],
      })
    );
    expect(html).toContain('Charminar SF Express');
    expect(html).not.toContain('Golden Temple Amritsar');
  });
});
