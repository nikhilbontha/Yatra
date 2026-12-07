import { describe, it, expect } from 'vitest';
import {
  TAMIL_NADU_2026_TRIP_ID,
  TAMIL_NADU_2026_TRIP,
  TAMIL_NADU_2026_ITINERARY_DAYS,
  TAMIL_NADU_2026_TRANSPORT_LEGS,
  TAMIL_NADU_2026_ACCOMMODATIONS,
  TAMIL_NADU_2026_PLACES,
  TAMIL_NADU_2026_CHECKLISTS,
  TAMIL_NADU_2026_NOTES,
  TAMIL_NADU_2026_DOCUMENTS,
  TAMIL_NADU_2026_PLANNED_BUDGET_ITEMS,
} from '@/lib/tamil-nadu-2026-seed';
import { CONFIRMED_TRIP_ID } from '@/lib/db';

describe('Tamil Nadu Temple Yatra 2026 — Complete Trip Data & Isolation', () => {
  it('1. defines unique trip ID separate from Jyotirlinga and matches Khammam 7-day master metadata', () => {
    expect(TAMIL_NADU_2026_TRIP.id).toBe(TAMIL_NADU_2026_TRIP_ID);
    expect(TAMIL_NADU_2026_TRIP.id).not.toBe(CONFIRMED_TRIP_ID);
    expect(TAMIL_NADU_2026_TRIP.title).toBe('Tamil Nadu Temple Yatra 2026');
    expect(TAMIL_NADU_2026_TRIP.status).toBe('planning');
    expect(TAMIL_NADU_2026_TRIP.startDate).toBe('2026-11-27');
    expect(TAMIL_NADU_2026_TRIP.endDate).toBe('2026-12-03');
    expect(TAMIL_NADU_2026_TRIP.origin).toBe('Khammam, Telangana');
    expect(TAMIL_NADU_2026_TRIP.destination).toBe('Khammam, Telangana');
    expect(TAMIL_NADU_2026_TRIP.totalBudget).toBe(5500);
    expect(TAMIL_NADU_2026_TRIP.description).toContain('Arunachala');
  });

  it('2. defines 7 chronological itinerary days from 27 Nov to 3 Dec 2026 with connection safety rules', () => {
    expect(TAMIL_NADU_2026_ITINERARY_DAYS).toHaveLength(7);
    expect(TAMIL_NADU_2026_ITINERARY_DAYS.map((d) => d.date)).toEqual([
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
    expect(TAMIL_NADU_2026_ITINERARY_DAYS.every((d) => d.tripId === TAMIL_NADU_2026_TRIP_ID)).toBe(true);

    const allDetails = TAMIL_NADU_2026_ITINERARY_DAYS.map((d) => d.details || '').join('\n');
    expect(allDetails).toContain('12760 Charminar SF Express');
    expect(allDetails).toContain('do NOT leave Chennai Egmore');
    expect(allDetails).toContain('Srirangam station by 22:45');
    expect(allDetails).toContain('Reach Madurai Junction by 08:30–08:45');
    expect(allDetails).toContain('Reach Rameswaram station by 20:15');
    expect(allDetails).toContain('do NOT replace with 22604');
    expect(allDetails).toContain('do NOT attempt Tuesday-night 12512 Raptisagar');
  });

  it('3. defines all 8 exact Sleeper/Tatkal trains with overnight date crossings and no fake PNRs', () => {
    expect(TAMIL_NADU_2026_TRANSPORT_LEGS).toHaveLength(8);
    expect(TAMIL_NADU_2026_TRANSPORT_LEGS.every((t) => t.tripId === TAMIL_NADU_2026_TRIP_ID)).toBe(true);

    const expectedNumbers = ['12760', '22675', '16351', '16343', '22662', '16854', '22606', '12621'];
    expect(TAMIL_NADU_2026_TRANSPORT_LEGS.map((t) => t.serviceNumber)).toEqual(expectedNumbers);

    // Overnight date changes
    const t12760 = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.serviceNumber === '12760');
    const t16351 = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.serviceNumber === '16351');
    const t22662 = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.serviceNumber === '22662');
    const t12621 = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.serviceNumber === '12621');

    expect(t12760?.departureTime).toBe('27 Nov 22:15');
    expect(t12760?.arrivalTime).toBe('28 Nov 06:55');
    expect(t16351?.departureTime).toBe('28 Nov 23:40');
    expect(t16351?.arrivalTime).toBe('29 Nov 02:30');
    expect(t22662?.departureTime).toBe('30 Nov 21:10');
    expect(t22662?.arrivalTime).toBe('1 Dec 03:48');
    expect(t12621?.departureTime).toBe('2 Dec 22:00');
    expect(t12621?.arrivalTime).toBe('3 Dec 05:19');

    // No fabricated PNR, seat, or confirmed live status; fare stays 0 until user enters actual paid Tatkal fare
    for (const leg of TAMIL_NADU_2026_TRANSPORT_LEGS) {
      expect(leg.pnr).toBeUndefined();
      expect(leg.coachSeat).toBeUndefined();
      expect(leg.status).toBe('Needs verification');
      expect(leg.fare).toBe(0);
      expect(leg.needsVerification).toBe(true);
    }
  });

  it('4. defines 3 accommodation placeholders, 12 places (5 mandatory P0 + 7 optional), checklists, notes, and 9 documents', () => {
    expect(TAMIL_NADU_2026_ACCOMMODATIONS).toHaveLength(3);
    expect(TAMIL_NADU_2026_ACCOMMODATIONS.every((s) => s.status === 'Not booked')).toBe(true);

    expect(TAMIL_NADU_2026_PLACES).toHaveLength(12);
    const mandatory = TAMIL_NADU_2026_PLACES.filter((p) => p.visitStatus === 'Planned');
    const optional = TAMIL_NADU_2026_PLACES.filter((p) => p.visitStatus === 'Optional');
    expect(mandatory).toHaveLength(5);
    expect(optional).toHaveLength(7);
    expect(mandatory.map((p) => p.name)).toEqual([
      'Sri Ranganathaswamy Temple',
      'Meenakshi Amman Temple',
      'Ramanathaswamy Temple',
      'Arunachaleswarar Temple',
      'Arunachala Girivalam (14 km Clockwise)',
    ]);

    expect(TAMIL_NADU_2026_CHECKLISTS).toHaveLength(33);
    expect(TAMIL_NADU_2026_NOTES).toHaveLength(5);
    expect(TAMIL_NADU_2026_DOCUMENTS).toHaveLength(9);
  });

  it('5. planned budget breakdown sums to ₹5,500', () => {
    const sum = TAMIL_NADU_2026_PLANNED_BUDGET_ITEMS.reduce((acc, item) => acc + item.amount, 0);
    expect(sum).toBe(5500);
  });
});
