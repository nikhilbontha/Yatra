import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentsView } from '@/components/views/DocumentsView';
import { Trip, BookingDocument, ItineraryDay } from '@/types/trip';

describe('Redesigned Tickets & Documents Page Verification Suite', () => {
  const jyotirlingaTrip: Trip = {
    id: '00000000-0000-4000-8000-000000000001',
    title: '2026 Jyotirlinga Yatra',
    origin: 'Hyderabad, Telangana',
    destination: 'Khammam, Telangana',
    startDate: '2026-11-17',
    endDate: '2026-12-05',
    totalBudget: 10000,
    emergencyReserve: 2000,
    openingCash: 3000,
    isActive: true,
    createdAt: '2026-10-24T00:00:00.000Z',
    updatedAt: '2026-10-24T00:00:00.000Z',
  };

  const tamilNaduTrip: Trip = {
    id: '00000000-0000-4000-8000-000000000002',
    title: '2026 Tamil Nadu Temple Yatra',
    origin: 'Chennai, Tamil Nadu',
    destination: 'Rameswaram, Tamil Nadu',
    startDate: '2026-12-10',
    endDate: '2026-12-15',
    totalBudget: 15000,
    emergencyReserve: 3000,
    openingCash: 4000,
    isActive: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const jyotirlingaDocs: BookingDocument[] = [
    {
      id: 'doc-jyo-1',
      tripId: jyotirlingaTrip.id,
      title: 'Hyderabad → Shirdi',
      docType: 'Train Ticket',
      category: 'Train Ticket',
      date: '17 Nov 2026',
      fileSize: '286 KB',
      offlineCached: true,
      createdAt: '2026-10-24T00:00:00.000Z',
      updatedAt: '2026-10-24T00:00:00.000Z',
    },
    {
      id: 'doc-jyo-2',
      tripId: jyotirlingaTrip.id,
      title: 'Shirdi Accommodation',
      docType: 'Hotel Receipt',
      category: 'Hotel Booking',
      date: '17 – 18 Nov 2026',
      fileSize: '412 KB',
      offlineCached: true,
      createdAt: '2026-10-24T00:00:00.000Z',
      updatedAt: '2026-10-24T00:00:00.000Z',
    },
    {
      id: 'doc-jyo-3',
      tripId: jyotirlingaTrip.id,
      title: 'Aadhaar Card (ID Proof)',
      docType: 'ID Proof',
      category: 'Identity Document',
      fileSize: '208 KB',
      offlineCached: true,
      createdAt: '2026-10-24T00:00:00.000Z',
      updatedAt: '2026-10-24T00:00:00.000Z',
    },
    {
      id: 'doc-jyo-4',
      tripId: jyotirlingaTrip.id,
      title: 'Shirdi Darshan Pass',
      docType: 'Temple Pass',
      category: 'Temple Entry',
      date: '18 Nov 2026',
      fileSize: '158 KB',
      offlineCached: true,
      createdAt: '2026-10-24T00:00:00.000Z',
      updatedAt: '2026-10-24T00:00:00.000Z',
    },
  ];

  const tamilNaduDocs: BookingDocument[] = [
    {
      id: 'doc-tn-1',
      tripId: tamilNaduTrip.id,
      title: 'Chennai Central → Madurai Express',
      docType: 'Train Ticket',
      category: 'Train Ticket',
      date: '10 Dec 2026',
      fileSize: '310 KB',
      offlineCached: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'doc-tn-2',
      tripId: tamilNaduTrip.id,
      title: 'Madurai TTDC Hotel Stay',
      docType: 'Hotel Receipt',
      category: 'Hotel Booking',
      date: '11 – 12 Dec 2026',
      fileSize: '390 KB',
      offlineCached: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  const allCombinedDocs = [...jyotirlingaDocs, ...tamilNaduDocs];

  it('1. Renders complete mockup visual hierarchy for active trip (Jyotirlinga)', () => {
    const html = renderToStaticMarkup(
      React.createElement(DocumentsView, {
        trip: jyotirlingaTrip,
        documents: allCombinedDocs,
      })
    );

    // Header & Titles
    expect(html).toContain('Documents');
    expect(html).toContain('ACTIVE TRIP');
    expect(html).toContain('2026 Jyotirlinga Yatra');
    expect(html).toContain('17 Nov – 5 Dec 2026');

    // 5 Sub-Tabs
    expect(html).toContain('My Documents');
    expect(html).toContain('Tickets');
    expect(html).toContain('ID Proofs');
    expect(html).toContain('Bookings');
    expect(html).toContain('Important');

    // Hero Showcase Card
    expect(html).toContain('All Trip Documents in One Place');
    expect(html).toContain('Keep your tickets, IDs, bookings and important files safe, organized and offline.');
    expect(html).toContain('Synced &amp; Available Offline');

    // Quick Access Section (8 categories)
    expect(html).toContain('Quick Access');
    expect(html).toContain('Train Tickets');
    expect(html).toContain('Bus Tickets');
    expect(html).toContain('Flight Tickets');
    expect(html).toContain('Stay Bookings');
    expect(html).toContain('Darshan Passes');
    expect(html).toContain('Emergency Docs');
    expect(html).toContain('Other Files');

    // Recent Documents Section & Mockup List Items
    expect(html).toContain('Recent Documents');
    expect(html).toContain('Upload Document');
    expect(html).toContain('Hyderabad → Shirdi');
    expect(html).toContain('Shirdi Accommodation');
    expect(html).toContain('Aadhaar Card (ID Proof)');
    expect(html).toContain('Shirdi Darshan Pass');
    expect(html).toContain('PDF');
    expect(html).toContain('286 KB');
    expect(html).toContain('412 KB');

    // Document Tools Section
    expect(html).toContain('Document Tools');
    expect(html).toContain('Scan Document');
    expect(html).toContain('Merge PDFs');
    expect(html).toContain('Compress');
    expect(html).toContain('Download All');

    // Bottom scenic artwork removed per user request
    expect(html).not.toContain('/images/flow/profile_bottom_generated_bg.jpg');

    // STRICT TRIP ISOLATION: Must NOT contain Tamil Nadu documents in Jyotirlinga view
    expect(html).not.toContain('Chennai Central → Madurai Express');
    expect(html).not.toContain('Madurai TTDC Hotel Stay');
  });

  it('2. Strictly isolates documents when switched to Tamil Nadu trip', () => {
    const html = renderToStaticMarkup(
      React.createElement(DocumentsView, {
        trip: tamilNaduTrip,
        documents: allCombinedDocs,
      })
    );

    // Displays Tamil Nadu Trip
    expect(html).toContain('2026 Tamil Nadu Temple Yatra');

    // Displays Tamil Nadu documents
    expect(html).toContain('Chennai Central → Madurai Express');
    expect(html).toContain('Madurai TTDC Hotel Stay');
    expect(html).toContain('310 KB');
    expect(html).toContain('390 KB');

    // STRICT TRIP ISOLATION: Must NOT contain Jyotirlinga documents in Tamil Nadu view
    expect(html).not.toContain('Hyderabad → Shirdi');
    expect(html).not.toContain('Shirdi Accommodation');
    expect(html).not.toContain('Shirdi Darshan Pass');
  });
});
