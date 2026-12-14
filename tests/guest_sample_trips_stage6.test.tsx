import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  GUEST_SAMPLE_IDS,
  GUEST_SAMPLE_TRIPS,
  getGuestSampleTripFullData,
  isGuestSampleTripId,
} from '@/lib/guest-sample-trips';
import { MyTripsLandingView } from '@/components/views/MyTripsLandingView';
import type { Trip } from '@/types/trip';

describe('Stage 6 — Guest Sample Trips & Authenticated Personal Isolation', () => {
  it('provides exactly 3 read-only sample trips (Completed, Ongoing, Upcoming) with full module data', () => {
    expect(GUEST_SAMPLE_TRIPS).toHaveLength(3);
    expect(GUEST_SAMPLE_TRIPS.map((t) => t.status)).toEqual(['completed', 'active', 'planning']);
    expect(isGuestSampleTripId(GUEST_SAMPLE_IDS.HIMALAYAN)).toBe(true);
    expect(isGuestSampleTripId(GUEST_SAMPLE_IDS.DARJEELING)).toBe(true);
    expect(isGuestSampleTripId(GUEST_SAMPLE_IDS.VARANASI)).toBe(true);
    expect(isGuestSampleTripId('00000000-0000-4000-8000-000000000001')).toBe(false);

    for (const st of GUEST_SAMPLE_TRIPS) {
      const full = getGuestSampleTripFullData(st.id);
      expect(full.trip.id).toBe(st.id);
      expect(full.days.length).toBeGreaterThan(0);
      expect(full.places.length).toBeGreaterThan(0);
      expect(full.places.every((p) => typeof p.mapUrl === 'string' && p.mapUrl.includes('maps.google.com'))).toBe(true);
      expect(full.transportLegs.length).toBeGreaterThan(0);
      expect(full.accommodations.length).toBeGreaterThan(0);
      expect(full.bookings.length).toBeGreaterThan(0);
      expect(full.documents.length).toBeGreaterThan(0);
      expect(full.checklists.length).toBeGreaterThan(0);
      expect(full.notes.length).toBeGreaterThan(0);
    }
  });

  it('renders Guest Mode with 3 sample trips before login and Personal Mode with only user trips after login', () => {
    const guestHtml = renderToStaticMarkup(
      <MyTripsLandingView
        trips={GUEST_SAMPLE_TRIPS}
        isGuestMode={true}
        activeTripId={GUEST_SAMPLE_IDS.DARJEELING}
        onSelectTrip={() => {}}
        onOpenCreateTrip={() => {}}
        onOpenTripHistory={() => {}}
        onOpenTripOverview={() => {}}
      />
    );

    expect(guestHtml).toContain('GUEST MODE');
    expect(guestHtml).toContain('Explore Sample Trips');
    expect(guestHtml).toContain('Sign In to Access Personal Trips');
    expect(guestHtml).toContain('Himalayan Pilgrimage (Sample)');
    expect(guestHtml).toContain('Darjeeling Exploration (Sample)');
    expect(guestHtml).toContain('Varanasi Spiritual Journey (Sample)');

    const personalTrips: Trip[] = [
      {
        id: 'user-personal-1',
        userId: 'user-a',
        title: 'My Private Tirupati Yatra',
        origin: 'Hyderabad',
        destination: 'Tirupati',
        startDate: '2026-11-27',
        endDate: '2026-11-29',
        totalBudget: 10000,
        emergencyReserve: 0,
        openingCash: 0,
        isActive: true,
        status: 'planning',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const authHtml = renderToStaticMarkup(
      <MyTripsLandingView
        trips={personalTrips}
        isGuestMode={false}
        activeTripId="user-personal-1"
        onSelectTrip={() => {}}
        onOpenCreateTrip={() => {}}
        onOpenTripHistory={() => {}}
        onOpenTripOverview={() => {}}
      />
    );

    expect(authHtml).toContain('My Private Tirupati Yatra');
    expect(authHtml).toContain('Your Trips');
    expect(authHtml).not.toContain('GUEST MODE');
    expect(authHtml).not.toContain('Himalayan Pilgrimage (Sample)');
    expect(authHtml).not.toContain('Darjeeling Exploration (Sample)');
    expect(authHtml).not.toContain('Varanasi Spiritual Journey (Sample)');
  });
});
