import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  calculateDaysBetween,
  addDaysToDateString,
  CONFIRMED_TRIP_ID,
  deleteCustomTrip,
  ensureConfirmedTransport,
  ensureConfirmedAccommodation,
  ensureConfirmedPlaces,
  ensureConfirmedChecklists,
  ensureConfirmedNotes,
} from '@/lib/db';
import { Trip, TripLifecycleStatus } from '@/types/trip';
import { MyTripsView } from '@/components/views/MyTripsView';
import { TripSwitcherModal, CreateTripModal } from '@/components/Modals';
import { SplashView } from '@/components/views/SplashView';
import { MyTripsLandingView } from '@/components/views/MyTripsLandingView';
import { CreateTripView } from '@/components/views/CreateTripView';
import { TripOverviewView } from '@/components/views/TripOverviewView';
import { TripSwitcherView } from '@/components/views/TripSwitcherView';
import { TripHistoryView } from '@/components/views/TripHistoryView';

describe('Multi-Trip Architecture & Trip Isolation System', () => {
  it('1. calculates duration and offsets accurately between arbitrary trip dates', () => {
    // Single day trip
    expect(calculateDaysBetween('2026-12-10', '2026-12-10')).toBe(1);

    // 9-day Tamil Nadu trip
    expect(calculateDaysBetween('2026-12-10', '2026-12-18')).toBe(9);

    // 19-day Jyotirlinga trip
    expect(calculateDaysBetween('2026-11-17', '2026-12-05')).toBe(19);

    // Date addition offset
    expect(addDaysToDateString('2026-12-10', 0)).toBe('2026-12-10');
    expect(addDaysToDateString('2026-12-10', 1)).toBe('2026-12-11');
    expect(addDaysToDateString('2026-12-10', 8)).toBe('2026-12-18');
  });

  it('2. strictly protects the confirmed Jyotirlinga trip from deletion', async () => {
    await expect(deleteCustomTrip(CONFIRMED_TRIP_ID)).rejects.toThrow(
      'The confirmed Jyotirlinga pilgrimage trip is protected and cannot be deleted.'
    );
  });

  it('3. ensures confirmed seeders do not run or inject data for non-canonical trip IDs', async () => {
    const customTripId = '11111111-2222-3333-4444-555555555555';

    // Calling ensureConfirmed functions on custom trip ID should immediately return without errors or cross-seeding
    await expect(ensureConfirmedTransport(customTripId)).resolves.toBeUndefined();
    await expect(ensureConfirmedAccommodation(customTripId)).resolves.toBeUndefined();
    await expect(ensureConfirmedPlaces(customTripId)).resolves.toBeUndefined();
    await expect(ensureConfirmedChecklists(customTripId)).resolves.toBeUndefined();
    await expect(ensureConfirmedNotes(customTripId)).resolves.toBeUndefined();
  });

  it('4. renders MyTripsView with multiple trips, active badges, and protection flags', () => {
    const sampleTrips: Trip[] = [
      {
        id: CONFIRMED_TRIP_ID,
        title: 'Complete Jyotirlinga Pilgrimage',
        origin: 'Hyderabad, Telangana',
        destination: 'Khammam, Telangana',
        startDate: '2026-11-17',
        endDate: '2026-12-05',
        totalBudget: 25000,
        emergencyReserve: 3000,
        openingCash: 5000,
        isActive: true,
        status: 'active',
        createdAt: '2026-10-14T00:00:00.000Z',
        updatedAt: '2026-10-14T00:00:00.000Z',
      },
      {
        id: '99999999-8888-7777-6666-555555555555',
        title: '2026 Tamil Nadu Temple Yatra',
        origin: 'Chennai',
        destination: 'Rameswaram',
        startDate: '2026-12-10',
        endDate: '2026-12-18',
        totalBudget: 15000,
        emergencyReserve: 2000,
        openingCash: 3000,
        isActive: false,
        status: 'planning',
        createdAt: '2026-11-24T00:00:00.000Z',
        updatedAt: '2026-11-24T00:00:00.000Z',
      },
    ];

    const html = renderToStaticMarkup(
      <MyTripsView
        trips={sampleTrips}
        activeTripId={CONFIRMED_TRIP_ID}
        onSelectTrip={() => { }}
        onCreateTrip={() => { }}
        onEditTrip={() => { }}
      />
    );

    // Verify header title
    expect(html).toContain('My NIKDHARA Journeys');

    // Verify both trips render
    expect(html).toContain('Complete Jyotirlinga Pilgrimage');
    expect(html).toContain('2026 Tamil Nadu Temple Yatra');

    // Verify Jyotirlinga has protection badge and Active badge
    expect(html).toContain('Original Jyotirlinga Yatra');
    expect(html).toContain('Currently Active Trip');

    // Verify Tamil Nadu trip has Planning status badge and Open button
    expect(html).toContain('Planning');
    expect(html).toContain('Open This Trip');
    expect(html).toContain('Chennai');
    expect(html).toContain('Rameswaram');
    expect(html).toContain('9 Days');
  });

  it('5. renders TripSwitcherModal with all trips and switcher actions', () => {
    const sampleTrips: Trip[] = [
      {
        id: CONFIRMED_TRIP_ID,
        title: 'Complete Jyotirlinga Pilgrimage',
        origin: 'Hyderabad, Telangana',
        destination: 'Khammam, Telangana',
        startDate: '2026-11-17',
        endDate: '2026-12-05',
        totalBudget: 25000,
        emergencyReserve: 3000,
        openingCash: 5000,
        isActive: true,
        status: 'active',
        createdAt: '2026-10-14T00:00:00.000Z',
        updatedAt: '2026-10-14T00:00:00.000Z',
      },
      {
        id: '22222222-3333-4444-5555-666666666666',
        title: '2026 Tamil Nadu Temple Yatra',
        origin: 'Chennai',
        destination: 'Rameswaram',
        startDate: '2026-12-10',
        endDate: '2026-12-18',
        totalBudget: 15000,
        emergencyReserve: 2000,
        openingCash: 3000,
        isActive: false,
        status: 'planning',
        createdAt: '2026-11-24T00:00:00.000Z',
        updatedAt: '2026-11-24T00:00:00.000Z',
      },
    ];

    const html = renderToStaticMarkup(
      <TripSwitcherModal
        trips={sampleTrips}
        activeTripId={CONFIRMED_TRIP_ID}
        onSelectTrip={() => { }}
        onCreateNewTrip={() => { }}
        onOpenMyTripsView={() => { }}
        onClose={() => { }}
      />
    );

    expect(html).toContain('Switch Active Pilgrimage Yatra');
    expect(html).toContain('Complete Jyotirlinga Pilgrimage');
    expect(html).toContain('2026 Tamil Nadu Temple Yatra');
    expect(html).toContain('+ Create New Trip');
    expect(html).toContain('Manage All Trips');
  });

  it('6. renders CreateTripModal with required trip creation inputs', () => {
    const html = renderToStaticMarkup(
      <CreateTripModal
        onSave={async () => { }}
        onClose={() => { }}
      />
    );

    expect(html).toContain('Create New Sacred Yatra');
    expect(html).toContain('Trip Name *');
    expect(html).toContain('Origin *');
    expect(html).toContain('Destination *');
    expect(html).toContain('Start Date *');
    expect(html).toContain('End Date *');
    expect(html).toContain('Create Trip &amp; Generate Days');
  });

  it('7. renders Page 01 SplashView with Welcome branding and 5s prompt', () => {
    const html = renderToStaticMarkup(
      <SplashView onContinue={() => { }} autoTransitionSeconds={5} />
    );
    expect(html).toContain('NIKDHARA');
    expect(html).toContain('The Journey Through Every Landscape of Bharat');
    expect(html).toContain('Your Journey Starts Here');
    expect(html).not.toContain('Tap to enter');
  });

  it('8. renders Page 02 MyTripsLandingView with Jyotirlinga, Tamil Nadu, and New Trip button', () => {
    const sampleTrips: Trip[] = [
      {
        id: CONFIRMED_TRIP_ID,
        title: '2026 Jyotirlinga Yatra',
        origin: 'Hyderabad',
        destination: 'Khammam',
        startDate: '2026-11-17',
        endDate: '2026-12-05',
        totalBudget: 10000,
        emergencyReserve: 1500,
        openingCash: 2000,
        isActive: true,
        status: 'completed',
        createdAt: '2026-10-14T00:00:00.000Z',
        updatedAt: '2026-10-14T00:00:00.000Z',
      },
    ];

    const html = renderToStaticMarkup(
      <MyTripsLandingView
        trips={sampleTrips}
        activeTripId={CONFIRMED_TRIP_ID}
        onSelectTrip={() => { }}
        onOpenCreateTrip={() => { }}
        onOpenTripHistory={() => { }}
        onOpenTripOverview={() => { }}
      />
    );
    expect(html).toContain('My Trips');
    expect(html).toContain('2026 Jyotirlinga Yatra');
    expect(html).toContain('+ NEW TRIP');
    expect(html).toContain('Recent Journeys');
  });

  it('9. renders Page 04 TripOverviewView with progress, quick actions and destinations', () => {
    const sampleTrip: Trip = {
      id: '00000000-0000-4000-8000-000000000002',
      title: '2026 Tamil Nadu Temple Yatra',
      origin: 'Chennai',
      destination: 'Kanyakumari, Tamil Nadu',
      startDate: '2026-12-10',
      endDate: '2026-12-18',
      totalBudget: 10000,
      emergencyReserve: 1500,
      openingCash: 1500,
      isActive: true,
      status: 'planning',
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    };

    const html = renderToStaticMarkup(
      <TripOverviewView
        trip={sampleTrip}
        days={[]}
        expenses={[]}
        onBack={() => { }}
        onEnterWorkspace={() => { }}
        onOpenQuickAction={() => { }}
      />
    );
    expect(html).toContain('Trip Overview');
    expect(html).toContain('2026 Tamil Nadu Temple Yatra');
    expect(html).toContain('Trip Progress');
    expect(html).toContain('Quick Actions');
    expect(html).toContain('Documents');
  });

  it('10. renders Page 05 TripSwitcherView with all trips and create button', () => {
    const sampleTrips: Trip[] = [
      {
        id: CONFIRMED_TRIP_ID,
        title: '2026 Jyotirlinga Yatra',
        origin: 'Hyderabad',
        destination: 'Khammam',
        startDate: '2026-11-17',
        endDate: '2026-12-05',
        totalBudget: 10000,
        emergencyReserve: 1500,
        openingCash: 2000,
        isActive: true,
        status: 'completed',
        createdAt: '2026-10-14T00:00:00.000Z',
        updatedAt: '2026-10-14T00:00:00.000Z',
      },
    ];

    const html = renderToStaticMarkup(
      <TripSwitcherView
        trips={sampleTrips}
        activeTripId={CONFIRMED_TRIP_ID}
        onBack={() => { }}
        onSelectTrip={() => { }}
        onOpenCreateTrip={() => { }}
      />
    );
    expect(html).toContain('Switch Trip');
    expect(html).toContain('Choose a trip to continue or create a new one.');
    expect(html).toContain('Create New Trip');
  });

  it('11. renders Page 06 TripHistoryView with past journeys and filters', () => {
    const sampleTrips: Trip[] = [
      {
        id: CONFIRMED_TRIP_ID,
        title: '2026 Jyotirlinga Yatra',
        origin: 'Hyderabad',
        destination: 'Khammam',
        startDate: '2026-11-17',
        endDate: '2026-12-05',
        totalBudget: 10000,
        emergencyReserve: 1500,
        openingCash: 2000,
        isActive: true,
        status: 'completed',
        createdAt: '2026-10-14T00:00:00.000Z',
        updatedAt: '2026-10-14T00:00:00.000Z',
      },
    ];

    const html = renderToStaticMarkup(
      <TripHistoryView
        trips={sampleTrips}
        onBack={() => { }}
        onSelectTrip={() => { }}
        onOpenTripOverview={() => { }}
      />
    );
    expect(html).toContain('Trip History');
    expect(html).toContain('My past, present &amp; future journeys');
    expect(html).toContain('Current Trips');
    expect(html).toContain('Completed Trips');
    expect(html).toContain('Added Trips');
    expect(html).toContain('All Trips');
    expect(html).toContain('2026');
  });
});
