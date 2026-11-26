import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SplashView } from '@/components/views/SplashView';
import { MyTripsLandingView } from '@/components/views/MyTripsLandingView';
import { CreateTripView } from '@/components/views/CreateTripView';
import { TripOverviewView } from '@/components/views/TripOverviewView';
import { TripSwitcherView } from '@/components/views/TripSwitcherView';
import { TripHistoryView } from '@/components/views/TripHistoryView';
import { ItineraryView } from '@/components/views/ItineraryView';
import { BudgetView } from '@/components/views/BudgetView';
import { AccommodationView } from '@/components/views/AccommodationView';
import { TicketsView } from '@/components/views/TicketsView';
import { DocumentsView } from '@/components/views/DocumentsView';
import { ChecklistsView } from '@/components/views/ChecklistsView';
import { NotesView } from '@/components/views/NotesView';
import { PlacesView } from '@/components/views/PlacesView';
import { Navigation } from '@/components/Navigation';
import { ProfileModal } from '@/components/modals/ProfileModal';
import { INITIAL_TRIP, INITIAL_NOTES } from '@/lib/seed-data';
import { CONFIRMED_ITINERARY_DAYS, CONFIRMED_PLACES, CONFIRMED_TRANSPORT_LEGS, CONFIRMED_ACCOMMODATION_STAYS } from '@/lib/itinerary-data';
import { calculateBudget } from '@/lib/calculations';
import { CONFIRMED_TRIP_ID, TAMIL_NADU_TRIP_ID } from '@/lib/db';
import { Trip } from '@/types/trip';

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
  status: 'planning',
  createdAt: '2026-11-20T00:00:00.000Z',
  updatedAt: '2026-11-20T00:00:00.000Z',
};

const QA_TEST_TRIP: Trip = {
  id: '00000000-0000-4000-8000-000000000099',
  title: 'QA Test Trip',
  origin: 'Hyderabad',
  destination: 'Varanasi',
  startDate: '2026-12-01',
  endDate: '2026-12-05',
  totalBudget: 12000,
  emergencyReserve: 2000,
  openingCash: 3000,
  isActive: false,
  status: 'planning',
  createdAt: '2026-11-25T00:00:00.000Z',
  updatedAt: '2026-11-25T00:00:00.000Z',
};

describe('YATRA — Complete Multi-Trip Application QA Audit (All 14 Pages & Navigation)', () => {
  it('renders Pages 01–06 (Splash, My Trips, Create Trip, Trip Overview, Trip Switcher, Trip History) cleanly', () => {
    const splashHtml = renderToStaticMarkup(React.createElement(SplashView, { onContinue: () => {} }));
    expect(splashHtml).toContain('NIKDHARA');
    expect(splashHtml).not.toContain('Tap to enter');
    expect(splashHtml).toContain('object-contain');
    expect(splashHtml).toContain('h-[100dvh]');

    const myTripsHtml = renderToStaticMarkup(
      React.createElement(MyTripsLandingView, {
        trips: [INITIAL_TRIP, TAMIL_NADU_TRIP, QA_TEST_TRIP],
        activeTripId: INITIAL_TRIP.id,
        onSelectTrip: () => {},
        onOpenCreateTrip: () => {},
        onOpenTripHistory: () => {},
        onOpenTripOverview: () => {},
      })
    );
    expect(myTripsHtml).toContain(INITIAL_TRIP.title);
    expect(myTripsHtml).toContain('2026 Tamil Nadu Temple Yatra');

    const createTripHtml = renderToStaticMarkup(
      React.createElement(CreateTripView, { onBack: () => {}, onCreateTrip: () => {} })
    );
    expect(createTripHtml).toContain('Create');

    const overviewHtml = renderToStaticMarkup(
      React.createElement(TripOverviewView, {
        trip: INITIAL_TRIP,
        days: CONFIRMED_ITINERARY_DAYS,
        expenses: [],
        onBack: () => {},
        onEnterWorkspace: () => {},
        onOpenQuickAction: () => {},
      })
    );
    expect(overviewHtml).toContain(INITIAL_TRIP.title);
    expect(overviewHtml).not.toContain('bottom_landscape_clean_nobutton.jpg');

    const switcherHtml = renderToStaticMarkup(
      React.createElement(TripSwitcherView, {
        trips: [INITIAL_TRIP, TAMIL_NADU_TRIP, QA_TEST_TRIP],
        activeTripId: INITIAL_TRIP.id,
        onBack: () => {},
        onSelectTrip: () => {},
        onOpenCreateTrip: () => {},
      })
    );
    expect(switcherHtml).toContain('QA Test Trip');

    const historyHtml = renderToStaticMarkup(
      React.createElement(TripHistoryView, {
        trips: [INITIAL_TRIP, TAMIL_NADU_TRIP],
        onBack: () => {},
        onSelectTrip: () => {},
        onOpenTripOverview: () => {},
      })
    );
    expect(historyHtml).toContain('Trip History');
  });

  it('renders Pages 07A–14 (Itinerary, Budget, Accommodation, Tickets, Documents, Checklist, Notes, Places) with zero 9:41/5G and zero bottom image', () => {
    const budgetCalc = calculateBudget(INITIAL_TRIP, []);

    const pages = [
      renderToStaticMarkup(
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
        })
      ),
      renderToStaticMarkup(
        React.createElement(BudgetView, {
          trip: INITIAL_TRIP,
          expenses: [],
          budgetCalc,
          onAddExpense: () => {},
          onEditExpense: () => {},
          onDeleteExpense: () => {},
          onEditTripSettings: () => {},
        })
      ),
      renderToStaticMarkup(
        React.createElement(AccommodationView, {
          trip: INITIAL_TRIP,
          days: CONFIRMED_ITINERARY_DAYS,
          accommodations: CONFIRMED_ACCOMMODATION_STAYS,
          onSaveStay: () => {},
          onDeleteStay: () => {},
        })
      ),
      renderToStaticMarkup(
        React.createElement(TicketsView, {
          trip: INITIAL_TRIP,
          days: CONFIRMED_ITINERARY_DAYS,
          documents: [],
          transportLegs: CONFIRMED_TRANSPORT_LEGS,
          onSaveDocument: () => {},
          onDeleteDocument: () => {},
        })
      ),
      renderToStaticMarkup(
        React.createElement(DocumentsView, {
          trip: INITIAL_TRIP,
          days: CONFIRMED_ITINERARY_DAYS,
          documents: [],
          onSaveDocument: () => {},
          onDeleteDocument: () => {},
        })
      ),
      renderToStaticMarkup(
        React.createElement(ChecklistsView, {
          trip: INITIAL_TRIP,
          days: CONFIRMED_ITINERARY_DAYS,
          checklists: [],
        })
      ),
      renderToStaticMarkup(
        React.createElement(NotesView, {
          trip: INITIAL_TRIP,
          days: CONFIRMED_ITINERARY_DAYS,
          notes: INITIAL_NOTES,
        })
      ),
      renderToStaticMarkup(
        React.createElement(PlacesView, {
          trip: INITIAL_TRIP,
          days: CONFIRMED_ITINERARY_DAYS,
          places: CONFIRMED_PLACES,
        })
      ),
    ];

    for (const html of pages) {
      expect(html.length).toBeGreaterThan(200);
      expect(html).not.toContain('9:41');
      expect(html).not.toContain('5G');
      expect(html).not.toContain('profile_bottom_generated_bg.jpg');
      expect(html).not.toContain('.user_uploaded');
    }
  });

  it('verifies Bottom Navigation (Home, Plan, Budget, Tickets, Stay, Documents) and Profile Menu items', () => {
    const navHtml = renderToStaticMarkup(
      React.createElement(Navigation, {
        activeTab: 'home',
        onTabChange: () => {},
      })
    );
    expect(navHtml).toContain('>Home<');
    expect(navHtml).toContain('>Plan<');
    expect(navHtml).toContain('>Budget<');
    expect(navHtml).toContain('>Tickets<');
    expect(navHtml).toContain('>Stay<');
    expect(navHtml).toContain('>Documents<');

    const profileHtml = renderToStaticMarkup(
      React.createElement(ProfileModal, {
        isOpen: true,
        onClose: () => {},
        trip: INITIAL_TRIP,
        cloudUser: { email: 'nikhil@example.com' },
        isCloudConnected: true,
        syncStatus: 'synced',
        onSync: () => {},
        onExportBackup: () => {},
        onRestoreBackup: () => {},
        onSelectTrip: () => {},
        onSignOut: () => {},
      })
    );
    expect(profileHtml).toContain('Cloud Storage');
    expect(profileHtml).toContain('Settings');
    expect(profileHtml).toContain('Backups');
    expect(profileHtml).toContain('Account');
    expect(profileHtml).toContain('Restore Data');
    expect(profileHtml).toContain('Export');
    expect(profileHtml).toContain('Offline Access');
  });
});
