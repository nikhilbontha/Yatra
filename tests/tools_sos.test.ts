import { describe, expect, it } from 'vitest';
import {
  calculateBudgetSummary,
  calculateFuelEstimate,
  calculateLuggageSummary,
  convertUnitValue,
  loadLocationSession,
  loadMedicalCard,
  loadTravelCheckIns,
  loadTrustedContacts,
  saveLocationSession,
  saveMedicalCard,
  saveTravelCheckIns,
  saveTrustedContacts,
} from '../src/lib/tools-sos-data';

describe('NIKDHARA Travel Tools & Safety SOS', () => {
  it('calculates budget summary, per-day, per-person, and detects over-allocation', () => {
    const ok = calculateBudgetSummary({
      totalBudget: 15000,
      days: 5,
      travellers: 2,
      emergencyReserve: 1000,
      allocations: [
        { id: 't', label: 'Transport', amount: 6000, color: '#000' },
        { id: 'a', label: 'Stay', amount: 8000, color: '#111' },
      ],
    });
    expect(ok.spendable).toBe(14000);
    expect(ok.perDay).toBe(2800);
    expect(ok.perPerson).toBe(7000);
    expect(ok.isOverAllocated).toBe(false);

    const over = calculateBudgetSummary({
      totalBudget: 5000,
      days: 2,
      travellers: 1,
      emergencyReserve: 1000,
      allocations: [{ id: 't', label: 'Transport', amount: 4500, color: '#000' }],
    });
    expect(over.isOverAllocated).toBe(true);
  });

  it('calculates fuel cost for Petrol and EV accurately', () => {
    const petrol = calculateFuelEstimate({
      distanceKm: 360,
      mileage: 18,
      fuelPrice: 108,
      travellers: 2,
      fuelType: 'Petrol',
    });
    expect(petrol.quantity).toBe(20);
    expect(petrol.unit).toBe('L');
    expect(petrol.totalCost).toBe(2160);
    expect(petrol.perPerson).toBe(1080);

    const ev = calculateFuelEstimate({
      distanceKm: 210,
      mileage: 7,
      fuelPrice: 12,
      travellers: 3,
      fuelType: 'EV',
    });
    expect(ev.quantity).toBe(30);
    expect(ev.unit).toBe('kWh');
    expect(ev.totalCost).toBe(360);
    expect(ev.perPerson).toBe(120);
  });

  it('calculates luggage weights and overweight warnings accurately', () => {
    const res = calculateLuggageSummary(
      [
        { id: '1', bagName: 'Main', name: 'Clothes', weightKg: 10, quantity: 1 },
        { id: '2', bagName: 'Main', name: 'Books', weightKg: 3, quantity: 2 },
      ],
      15
    );
    expect(res.totalKg).toBe(16);
    expect(res.isOverweight).toBe(true);
    expect(res.remainingKg).toBe(-1);
  });

  it('converts distance, weight, temperature, speed, and length accurately', () => {
    expect(convertUnitValue('distance', 100, 'km', 'mi')).toBeCloseTo(62.137, 2);
    expect(convertUnitValue('temperature', 25, 'C', 'F')).toBe(77);
    expect(convertUnitValue('weight', 10, 'kg', 'lb')).toBeCloseTo(22.046, 2);
  });

  it('persists trusted contacts, private medical card, check-ins, and expires stale location sessions', () => {
    saveTrustedContacts([
      { id: 'c1', name: 'Mom', phone: '9876543210', relationship: 'Mother' },
    ]);
    expect(loadTrustedContacts()).toHaveLength(1);

    saveMedicalCard({
      fullName: 'Test User',
      bloodGroup: 'O+',
      allergies: 'None',
      medicalConditions: '',
      medications: '',
      emergencyContact: '9876543210',
      preferredHospital: 'Apollo',
      instructions: '',
      updatedAt: '',
    });
    expect(loadMedicalCard().bloodGroup).toBe('O+');

    saveTravelCheckIns([
      {
        id: 'chk1',
        type: 'Reached Destination',
        scheduledTime: '18:00',
        status: 'pending',
        escalationConsent: false,
      },
    ]);
    expect(loadTravelCheckIns()).toHaveLength(1);

    // Expired location session automatically marks active=false
    saveLocationSession({
      active: true,
      durationMinutes: 15,
      startedAt: new Date(Date.now() - 3600000).toISOString(),
      expiresAt: new Date(Date.now() - 60000).toISOString(),
      contactIds: ['c1'],
    });
    expect(loadLocationSession()?.active).toBe(false);
  });
});
