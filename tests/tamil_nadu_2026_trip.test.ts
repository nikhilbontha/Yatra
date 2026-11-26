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
  it('1. defines unique trip ID separate from Jyotirlinga and matches master metadata', () => {
    expect(TAMIL_NADU_2026_TRIP.id).toBe(TAMIL_NADU_2026_TRIP_ID);
    expect(TAMIL_NADU_2026_TRIP.id).not.toBe(CONFIRMED_TRIP_ID);
    expect(TAMIL_NADU_2026_TRIP.title).toBe('Tamil Nadu Temple Yatra 2026');
    expect(TAMIL_NADU_2026_TRIP.status).toBe('planning');
    expect(TAMIL_NADU_2026_TRIP.startDate).toBe('2026-11-27');
    expect(TAMIL_NADU_2026_TRIP.endDate).toBe('2026-12-02');
    expect(TAMIL_NADU_2026_TRIP.origin).toContain('Vijayawada');
    expect(TAMIL_NADU_2026_TRIP.destination).toContain('Khammam');
    expect(TAMIL_NADU_2026_TRIP.totalBudget).toBe(5000);
    expect(TAMIL_NADU_2026_TRIP.description).toContain('Arunachala Girivalam');
  });

  it('2. defines 6 chronological itinerary days from 27 Nov to 2 Dec 2026 with operational rules', () => {
    expect(TAMIL_NADU_2026_ITINERARY_DAYS).toHaveLength(6);
    expect(TAMIL_NADU_2026_ITINERARY_DAYS.map((d) => d.date)).toEqual([
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
    expect(TAMIL_NADU_2026_ITINERARY_DAYS.every((d) => d.tripId === TAMIL_NADU_2026_TRIP_ID)).toBe(true);

    const allDetails = TAMIL_NADU_2026_ITINERARY_DAYS.map((d) => d.details || '').join('\n');
    expect(allDetails).toContain('Reach Srirangam Railway Station by 21:30–21:45');
    expect(allDetails).toContain('Be at Rameswaram station by ~12:30');
    expect(allDetails).toContain('Bus operator, boarding point and exact departure time must be verified live before booking');
    expect(allDetails).toContain('Reach Tiruvannamalai Railway Station by ~11:00');
  });

  it('3. defines all 8 transport records with preferred, backup, and critical flags without fake live data', () => {
    expect(TAMIL_NADU_2026_TRANSPORT_LEGS).toHaveLength(8);
    expect(TAMIL_NADU_2026_TRANSPORT_LEGS.every((t) => t.tripId === TAMIL_NADU_2026_TRIP_ID)).toBe(true);

    const t20849 = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.serviceNumber === '20849');
    const t22605 = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.serviceNumber === '22605');
    const t16358 = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.serviceNumber === '16358');
    const t22661 = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.serviceNumber === '22661');
    const t16344 = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.serviceNumber === '16344');
    const bus = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.mode === 'State Bus');
    const t22606 = TAMIL_NADU_2026_TRANSPORT_LEGS.find((t) => t.serviceNumber === '22606');

    expect(t20849?.notes).toContain('Preferred');
    expect(t22605?.notes).toContain('Backup');
    expect(t16358?.notes).toContain('Backup');
    expect(t22661?.notes).toContain('CRITICAL');
    expect(t16344?.notes).toContain('CRITICAL');
    expect(bus?.notes).toContain('CRITICAL');
    expect(t22606?.fare).toBe(600);

    // No fabricated PNR, seat, or confirmed live status
    for (const leg of TAMIL_NADU_2026_TRANSPORT_LEGS) {
      expect(leg.pnr).toBeUndefined();
      expect(leg.coachSeat).toBeUndefined();
      expect(leg.status).toBe('Needs verification');
      expect(leg.needsVerification).toBe(true);
    }
  });

  it('4. defines 3 budget accommodations, 10 places (5 mandatory + 5 optional), 50 checklists, 8 notes, and 8 documents', () => {
    expect(TAMIL_NADU_2026_ACCOMMODATIONS).toHaveLength(3);
    expect(TAMIL_NADU_2026_ACCOMMODATIONS.every((s) => s.estimatedCost === 300)).toBe(true);

    expect(TAMIL_NADU_2026_PLACES).toHaveLength(10);
    const mandatory = TAMIL_NADU_2026_PLACES.filter((p) => p.visitStatus === 'Planned');
    const optional = TAMIL_NADU_2026_PLACES.filter((p) => p.visitStatus === 'Optional');
    expect(mandatory).toHaveLength(5);
    expect(optional).toHaveLength(5);
    expect(mandatory.map((p) => p.name)).toEqual([
      'Sri Ranganathaswamy Temple',
      'Ramanathaswamy Temple',
      'Meenakshi Amman Temple',
      'Arunachaleswarar Temple',
      'Arunachala Hill / Girivalam Route',
    ]);

    expect(TAMIL_NADU_2026_CHECKLISTS).toHaveLength(50);
    expect(TAMIL_NADU_2026_NOTES).toHaveLength(8);
    expect(TAMIL_NADU_2026_DOCUMENTS).toHaveLength(8);
  });

  it('5. planned budget breakdown sums exactly to ₹5,000', () => {
    const sum = TAMIL_NADU_2026_PLANNED_BUDGET_ITEMS.reduce((acc, item) => acc + item.amount, 0);
    expect(sum).toBe(5000);
  });
});
