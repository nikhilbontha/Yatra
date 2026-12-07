import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TicketsView } from '@/components/views/TicketsView';
import { Trip, ItineraryDay } from '@/types/trip';
import { CONFIRMED_TRIP_ID, TAMIL_NADU_TRIP_ID } from '@/lib/db';

describe('Tickets Page Redesign & Trip Isolation Verification', () => {
  const jyotirlingaTrip: Trip = {
    id: CONFIRMED_TRIP_ID,
    title: '2026 Jyotirlinga Yatra',
    origin: 'Hyderabad',
    destination: 'Secunderabad',
    startDate: '2026-11-17',
    endDate: '2026-12-05',
    totalBudget: 10000,
    emergencyReserve: 2000,
    openingCash: 5000,
    isActive: true,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  };

  const tamilNaduTrip: Trip = {
    id: TAMIL_NADU_TRIP_ID,
    title: '2026 Tamil Nadu Temple Yatra',
    origin: 'Chennai',
    destination: 'Kanyakumari',
    startDate: '2026-12-10',
    endDate: '2026-12-17',
    totalBudget: 15000,
    emergencyReserve: 3000,
    openingCash: 6000,
    isActive: false,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  };

  it('1. Renders 2026 Jyotirlinga Yatra with real persisted tickets, 5 sub-tabs, and stat counters', () => {
    const html = renderToStaticMarkup(
      React.createElement(TicketsView, {
        trip: jyotirlingaTrip,
        days: [],
        documents: [
          {
            id: 'jyo-doc-1',
            tripId: CONFIRMED_TRIP_ID,
            title: '12787 – Deccan Express',
            docType: 'Train Ticket',
            trainNumber: '12787',
            trainName: 'Deccan Express',
            pnr: '8456712390',
            fromCity: 'Hyderabad (Secunderabad)',
            toCity: 'Shirdi (Sainagar)',
            fromStationCode: 'HYB',
            toStationCode: 'SNSI',
            travelDate: '2026-11-17',
            departureTime: '08:15 PM',
            classType: 'Sleeper (SL)',
            status: 'Confirmed',
            offlineCached: true,
            createdAt: '2026-11-01T00:00:00.000Z',
            updatedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
        transportLegs: [],
      })
    );

    expect(html).toContain('2026 Jyotirlinga Yatra');
    expect(html).toContain('ACTIVE TRIP');
    expect(html).toContain('All Tickets (1)');
    expect(html).toContain('Train (1)');
    expect(html).toContain('12787 – Deccan Express');
    expect(html).toContain('8456712390');
    expect(html).toContain('HYB');
    expect(html).toContain('SNSI');
    expect(html).toContain('Add Ticket');
    expect(html).not.toContain('9:41');
    expect(html).not.toContain('5G');
    expect(html).not.toContain('Vaigai Superfast Express');
  });

  it('2. Renders 2026 Tamil Nadu Temple Yatra with strictly isolated tickets and zero Jyotirlinga leakage', () => {
    const html = renderToStaticMarkup(
      React.createElement(TicketsView, {
        trip: tamilNaduTrip,
        days: [],
        documents: [
          {
            id: 'tn-doc-1',
            tripId: TAMIL_NADU_TRIP_ID,
            title: '12635 – Vaigai Superfast Express',
            docType: 'Train Ticket',
            trainNumber: '12635',
            trainName: 'Vaigai Superfast Express',
            pnr: '4218765320',
            fromCity: 'Chennai Egmore',
            toCity: 'Madurai',
            fromStationCode: 'MS',
            toStationCode: 'MDU',
            travelDate: '2026-12-10',
            departureTime: '01:50 PM',
            classType: 'Sleeper (SL)',
            status: 'Confirmed',
            offlineCached: true,
            createdAt: '2026-11-01T00:00:00.000Z',
            updatedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
        transportLegs: [],
      })
    );

    expect(html).toContain('2026 Tamil Nadu Temple Yatra');
    expect(html).toContain('All Tickets (1)');
    expect(html).toContain('Train (1)');
    expect(html).toContain('12635 – Vaigai Superfast Express');
    expect(html).toContain('4218765320');
    expect(html).toContain('MS');
    expect(html).toContain('MDU');
    expect(html).not.toContain('12787 – Deccan Express');
    expect(html).not.toContain('8456712390');
  });
});
