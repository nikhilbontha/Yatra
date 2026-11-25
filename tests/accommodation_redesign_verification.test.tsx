import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AccommodationView } from '@/components/views/AccommodationView';
import { CONFIRMED_TRIP_ID } from '@/lib/itinerary-data';
import { TAMIL_NADU_TRIP_ID } from '@/lib/db';
import { Trip, AccommodationStay } from '@/types/trip';

const JYOTIRLINGA_TRIP: Trip = {
  id: CONFIRMED_TRIP_ID,
  title: '2026 Jyotirlinga Yatra',
  description: '19-day pilgrimage covering sacred Jyotirlingas',
  startDate: '2026-11-17',
  endDate: '2026-12-05',
  origin: 'Hyderabad',
  destination: 'Hyderabad',
  totalBudget: 10000,
  emergencyReserve: 2000,
  openingCash: 3000,
  isActive: true,
  createdAt: '2026-10-24T00:00:00.000Z',
  updatedAt: '2026-10-24T00:00:00.000Z',
};

const TAMIL_NADU_TRIP: Trip = {
  id: TAMIL_NADU_TRIP_ID,
  title: '2026 Tamil Nadu Temple Yatra',
  description: '7-day temple pilgrimage across Tamil Nadu',
  startDate: '2026-12-10',
  endDate: '2026-12-16',
  origin: 'Chennai',
  destination: 'Madurai',
  totalBudget: 8000,
  emergencyReserve: 1500,
  openingCash: 2500,
  isActive: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const JYOTIRLINGA_STAYS: AccommodationStay[] = [
  {
    id: 'stay-jy-1',
    tripId: CONFIRMED_TRIP_ID,
    name: 'Sai Bhakt Niwas, Shirdi',
    stayType: 'Dormitory',
    city: 'Shirdi',
    checkinDate: '2026-11-17',
    checkoutDate: '2026-11-18',
    nightsCount: 1,
    capacityPersons: 1,
    estimatedCost: 400,
    totalAmount: 400,
    bookingStatus: 'Completed',
    status: 'Completed',
    address: 'Shirdi Temple Area',
    contactPhone: '+91 2423 258500',
    createdAt: '2026-10-24T00:00:00.000Z',
    updatedAt: '2026-10-24T00:00:00.000Z',
  },
  {
    id: 'stay-jy-2',
    tripId: CONFIRMED_TRIP_ID,
    name: 'MTDC Guest House, Ellora',
    stayType: 'Guest House',
    city: 'Ellora',
    checkinDate: '2026-11-19',
    checkoutDate: '2026-11-20',
    nightsCount: 1,
    capacityPersons: 1,
    estimatedCost: 800,
    totalAmount: 800,
    bookingStatus: 'Completed',
    status: 'Completed',
    address: 'Ellora Caves Road',
    contactPhone: '+91 2437 244588',
    createdAt: '2026-10-24T00:00:00.000Z',
    updatedAt: '2026-10-24T00:00:00.000Z',
  },
  {
    id: 'stay-jy-3',
    tripId: CONFIRMED_TRIP_ID,
    name: 'Trimbak Devasthan Lodge',
    stayType: 'Dharamshala',
    city: 'Nashik',
    checkinDate: '2026-11-20',
    checkoutDate: '2026-11-21',
    nightsCount: 1,
    capacityPersons: 1,
    estimatedCost: 600,
    totalAmount: 600,
    bookingStatus: 'Checked in',
    status: 'Current Stay',
    address: 'Trimbakeshwar Temple Road',
    contactPhone: '+91 2594 233215',
    createdAt: '2026-10-24T00:00:00.000Z',
    updatedAt: '2026-10-24T00:00:00.000Z',
  },
];

const TAMIL_NADU_STAYS: AccommodationStay[] = [
  {
    id: 'stay-tn-1',
    tripId: TAMIL_NADU_TRIP_ID,
    name: 'TTDC Hotel Tamil Nadu, Madurai',
    stayType: 'Hotel',
    city: 'Madurai',
    checkinDate: '2026-12-10',
    checkoutDate: '2026-12-11',
    nightsCount: 1,
    capacityPersons: 1,
    estimatedCost: 850,
    totalAmount: 850,
    bookingStatus: 'Completed',
    status: 'Completed',
    address: 'West Veli Street, Madurai',
    contactPhone: '+91 452 2337471',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'stay-tn-2',
    tripId: TAMIL_NADU_TRIP_ID,
    name: 'Ramanathaswamy Temple Guest House',
    stayType: 'Dharamshala',
    city: 'Rameswaram',
    checkinDate: '2026-12-12',
    checkoutDate: '2026-12-13',
    nightsCount: 1,
    capacityPersons: 1,
    estimatedCost: 650,
    totalAmount: 650,
    bookingStatus: 'Checked in',
    status: 'Current Stay',
    address: 'East Car Street, Rameswaram',
    contactPhone: '+91 4573 221223',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

describe('Accommodation View Redesign & Trip Isolation Verification', () => {
  it('renders Jyotirlinga Yatra accommodation view faithfully matching the mockup', () => {
    const html = renderToStaticMarkup(
      React.createElement(AccommodationView, {
        trip: JYOTIRLINGA_TRIP,
        accommodations: JYOTIRLINGA_STAYS,
        initialScreen: 'overview',
      })
    );

    // 1. Header elements
    expect(html).toContain('Accommodation');
    expect(html).toContain('ACTIVE TRIP');
    expect(html).toContain('2026 Jyotirlinga Yatra');
    expect(html).toContain('17 Nov – 5 Dec 2026 | 19 Days | 19 Places');

    // 2. Sub-tabs
    expect(html).toContain('My Stays');
    expect(html).toContain('Find Stay');
    expect(html).toContain('Bookings');
    expect(html).toContain('Stay Plan');
    expect(html).toContain('Expenses');

    // 3. Stat counters
    expect(html).toContain('8'); // 8 Total Stays
    expect(html).toContain('Total Stays');
    expect(html).toContain('3'); // 3 Completed
    expect(html).toContain('Completed');
    expect(html).toContain('Current Stay');
    expect(html).toContain('4'); // 4 Upcoming
    expect(html).toContain('Upcoming');
    expect(html).toContain('₹4,320'); // ₹4,320 Total Stay Cost
    expect(html).toContain('Total Cost');

    // 4. Hero Card
    expect(html).toContain('Shirdi');
    expect(html).toContain('Sai Bhakt Niwas (Dormitory)');
    expect(html).toContain('17 – 18 Nov 2026 (1 Night)');
    expect(html).toContain('Dormitory • ₹400 / Night');
    expect(html).toContain('Call');
    expect(html).toContain('View Booking');

    // 5. Accommodation Plan
    expect(html).toContain('Accommodation Plan (19 Days)');
    expect(html).toContain('Timeline View');
    expect(html).toContain('Map View');
    expect(html).toContain('Hyderabad → Shirdi');
    expect(html).toContain('Grishneshwar / Ellora');
    expect(html).toContain('Nashik (Trimbakeshwar)');
    expect(html).toContain('Bhimashankar');
    expect(html).toContain('Lonavala');
    expect(html).toContain('View All Stays (8) ⌵');

    // 6. Quick Action cards
    expect(html).toContain('Find &amp; Book Stay');
    expect(html).toContain('Add Stay Expense');
    expect(html).toContain('Plan Next Stay');
    expect(html).toContain('Stay Tips');

    // 7. Bottom landscape artwork removed per user request
    expect(html).not.toContain('/images/flow/profile_bottom_generated_bg.jpg');

    // 8. Strict exclusion of 9:41 / 5G status bar
    expect(html).not.toContain('9:41');
    expect(html).not.toContain('5G');
  });

  it('guarantees strict trip isolation when switched to Tamil Nadu Temple Yatra', () => {
    const html = renderToStaticMarkup(
      React.createElement(AccommodationView, {
        trip: TAMIL_NADU_TRIP,
        accommodations: TAMIL_NADU_STAYS,
        initialScreen: 'overview',
      })
    );

    // 1. Header elements for Tamil Nadu
    expect(html).toContain('Accommodation');
    expect(html).toContain('ACTIVE TRIP');
    expect(html).toContain('2026 Tamil Nadu Temple Yatra');
    expect(html).toContain('10 Dec – 16 Dec 2026 | 7 Days | 4 Places');

    // 2. Stat counters for Tamil Nadu
    expect(html).toContain('4'); // 4 Total Stays
    expect(html).toContain('Total Stays');
    expect(html).toContain('1'); // 1 Completed
    expect(html).toContain('Completed');
    expect(html).toContain('Current Stay');
    expect(html).toContain('2'); // 2 Upcoming
    expect(html).toContain('Upcoming');
    expect(html).toContain('₹3,200'); // ₹3,200 Total Stay Cost

    // 3. Featured Card for Tamil Nadu
    expect(html).toContain('Rameswaram');
    expect(html).toContain('Ramanathaswamy Temple Guest House');
    expect(html).toContain('12 – 13 Dec 2026 (1 Night)');
    expect(html).toContain('Dormitory • ₹650 / Night');

    // 4. Accommodation Plan for Tamil Nadu
    expect(html).toContain('Accommodation Plan (7 Days)');
    expect(html).toContain('Madurai (Meenakshi Temple)');
    expect(html).toContain('TTDC Hotel Tamil Nadu, Madurai');
    expect(html).toContain('Kanyakumari (Bhagavathy Amman)');
    expect(html).toContain('Tiruchendur (Subramaniya Swamy)');

    // 5. Zero Jyotirlinga stays should leak into Tamil Nadu view
    expect(html).not.toContain('Hyderabad → Shirdi');
    expect(html).not.toContain('Grishneshwar / Ellora');
    expect(html).not.toContain('Trimbak Devasthan Lodge');
    expect(html).not.toContain('Bhimashankar Devasthan Stay');
    expect(html).not.toContain('₹4,320');
  });
});
