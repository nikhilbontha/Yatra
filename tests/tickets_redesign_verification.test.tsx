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

  it('1. Renders 2026 Jyotirlinga Yatra with exactly 8 tickets, 5 sub-tabs, and stat counters', () => {
    const html = renderToStaticMarkup(
      React.createElement(TicketsView, {
        trip: jyotirlingaTrip,
        days: [],
        documents: [],
        transportLegs: [],
      })
    );

    // Trip Header & Title
    expect(html).toContain('2026 Jyotirlinga Yatra');
    expect(html).toContain('17 Nov – 5 Dec 2026 | 19 Days | 19 Places');
    expect(html).toContain('ACTIVE TRIP');

    // Sub-Tabs
    expect(html).toContain('All Tickets (8)');
    expect(html).toContain('Train (3)');
    expect(html).toContain('Bus (2)');
    expect(html).toContain('Flight (1)');
    expect(html).toContain('Darshan (2)');

    // Stat Counters
    expect(html).toContain('8');
    expect(html).toContain('Total Tickets');
    expect(html).toContain('5');
    expect(html).toContain('Confirmed');
    expect(html).toContain('2');
    expect(html).toContain('Upcoming');
    expect(html).toContain('1');
    expect(html).toContain('Completed');
    expect(html).toContain('Offline Access');

    // Canonical Passes
    expect(html).toContain('12787 – Deccan Express');
    expect(html).toContain('8456712390');
    expect(html).toContain('HYB');
    expect(html).toContain('SNSI');

    expect(html).toContain('Nashik ➔ Bhimashankar');
    expect(html).toContain('MSRTC98456276');
    expect(html).toContain('NSK');
    expect(html).toContain('BMS');

    expect(html).toContain('Flight No: 6E-7284');
    expect(html).toContain('6E7K9M');
    expect(html).toContain('AMD');
    expect(html).toContain('IDR');

    expect(html).toContain('Sai Baba Darshan');
    expect(html).toContain('SAI202611180429');

    // Quick Action Cards
    expect(html).toContain('Add Ticket');
    expect(html).toContain('Scan Ticket');
    expect(html).toContain('Book Ticket');
    expect(html).toContain('Set Reminder');

    // Must NOT contain 9:41 or 5G fake top bar
    expect(html).not.toContain('9:41');
    expect(html).not.toContain('5G');

    // Must NOT leak Tamil Nadu specific tickets
    expect(html).not.toContain('Vaigai Superfast Express');
    expect(html).not.toContain('Madurai ➔ Rameswaram Air Bus');
  });

  it('2. Renders 2026 Tamil Nadu Temple Yatra with strictly isolated 4 tickets and zero Jyotirlinga leakage', () => {
    const html = renderToStaticMarkup(
      React.createElement(TicketsView, {
        trip: tamilNaduTrip,
        days: [],
        documents: [],
        transportLegs: [],
      })
    );

    // Trip Header & Title
    expect(html).toContain('2026 Tamil Nadu Temple Yatra');
    expect(html).toContain('10 Dec – 17 Dec 2026 | 8 Days | 12 Places');

    // Sub-Tabs for Tamil Nadu
    expect(html).toContain('All Tickets (4)');
    expect(html).toContain('Train (2)');
    expect(html).toContain('Bus (1)');
    expect(html).toContain('Flight (0)');
    expect(html).toContain('Darshan (1)');

    // Stat Counters for Tamil Nadu
    expect(html).toContain('4');
    expect(html).toContain('Total Tickets');
    expect(html).toContain('3');
    expect(html).toContain('Confirmed');
    expect(html).toContain('1');
    expect(html).toContain('Upcoming');
    expect(html).toContain('0');
    expect(html).toContain('Completed');

    // Canonical Passes for Tamil Nadu
    expect(html).toContain('12635 – Vaigai Superfast Express');
    expect(html).toContain('4218765320');
    expect(html).toContain('MS');
    expect(html).toContain('MDU');

    expect(html).toContain('Madurai ➔ Rameswaram Air Bus');
    expect(html).toContain('TNSTC772184');

    expect(html).toContain('22621 – Rameswaram Kanyakumari Express');
    expect(html).toContain('6108429315');

    expect(html).toContain('Special Darshan Entry');
    expect(html).toContain('MDU202612110845');

    // Strictly NO Jyotirlinga passes
    expect(html).not.toContain('12787 – Deccan Express');
    expect(html).not.toContain('Nashik ➔ Bhimashankar');
    expect(html).not.toContain('IndiGo');
    expect(html).not.toContain('Sai Baba Darshan');
    expect(html).not.toContain('8456712390');
  });
});
