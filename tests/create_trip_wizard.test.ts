import { beforeEach, describe, expect, it } from 'vitest';
import {
  computeSuggestedBudgetAllocation,
  computeTripDuration,
  createDefaultTripDraft,
  DraftPersistenceService,
  validateWizardStep,
} from '../src/lib/trip-wizard-types';

describe('NIKDHARA 7-Step Create New Trip Wizard', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  it('Step 1: validates required fields and calculates trip days & nights accurately', () => {
    const draft = createDefaultTripDraft('Hyderabad');
    expect(validateWizardStep(1, draft).length).toBeGreaterThan(0);

    draft.tripName = 'Tamil Nadu Temple Yatra 2026';
    draft.startDate = '2026-11-27';
    draft.endDate = '2026-12-02';
    expect(validateWizardStep(1, draft)).toHaveLength(0);

    const dur = computeTripDuration(draft.startDate, draft.endDate);
    expect(dur).toEqual({ days: 6, nights: 5, valid: true });

    // End date earlier than start date fails validation
    draft.endDate = '2026-11-20';
    expect(validateWizardStep(1, draft)).toContain('End Date cannot be earlier than Start Date.');
  });

  it('Step 4: computes suggested budget allocations within spendable budget and rejects invalid totals', () => {
    const allocs = computeSuggestedBudgetAllocation(5000, 500, 'Pilgrimage');
    const sum = allocs.reduce((s, a) => s + a.amount, 0);
    expect(sum).toBe(4500);

    const draft = createDefaultTripDraft();
    draft.totalBudget = 5000;
    draft.emergencyReserve = 500;
    draft.budgetAllocations = allocs;
    expect(validateWizardStep(4, draft)).toHaveLength(0);

    // Exceeding spendable budget fails validation
    draft.budgetAllocations[0].amount = 6000;
    expect(validateWizardStep(4, draft).length).toBeGreaterThan(0);
  });

  it('DraftPersistenceService: saves, restores, and clears wizard progress', () => {
    const draft = createDefaultTripDraft('Hyderabad');
    draft.tripName = 'Kedarnath Yatra';
    draft.currentStep = 4;
    draft.destinations = [
      {
        id: 'kedarnath',
        name: 'Kedarnath Dham',
        state: 'Uttarakhand',
        district: 'Rudraprayag',
        category: 'Char Dhams',
        coordinates: { lat: 30.7352, lng: 79.0669 },
      },
    ];
    DraftPersistenceService.save(draft);

    const loaded = DraftPersistenceService.load();
    expect(loaded).not.toBeNull();
    expect(loaded?.tripName).toBe('Kedarnath Yatra');
    expect(loaded?.currentStep).toBe(4);
    expect(loaded?.destinations[0].id).toBe('kedarnath');

    DraftPersistenceService.clear();
    expect(DraftPersistenceService.load()).toBeNull();
  });
});
