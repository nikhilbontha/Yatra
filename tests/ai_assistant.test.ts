import { describe, it, expect, beforeEach } from 'vitest';
import {
  AiPlannerDraftService,
  createDefaultAiPlannerAnswers,
  getAiPlannerReadiness,
} from '@/lib/ai-planner-types';
import {
  applyConversationalModification,
  extractRequirementsFromQuery,
  generateAiTripPlan,
  regenerateSingleAiDay,
  researchAndGeneratePlan,
} from '@/lib/ai-planner';

describe('NIKDHARA AI Travel Assistant — Types, Ask-Before-Planning & Real-Data Engine', () => {
  beforeEach(() => {
    AiPlannerDraftService.clear();
  });

  it('validates readiness and date/duration math in getAiPlannerReadiness', () => {
    const def = createDefaultAiPlannerAnswers();
    const initialCheck = getAiPlannerReadiness(def);
    expect(initialCheck.totalTravellers).toBe(2);
    expect(initialCheck.ready).toBe(false); // neither specific destinations nor targetStateOrRegion set yet

    def.targetStateOrRegion = 'Tamil Nadu';
    const readyCheck = getAiPlannerReadiness(def);
    expect(readyCheck.ready).toBe(true);
    expect(readyCheck.missing.length).toBe(0);
    expect(readyCheck.computedDays).toBeGreaterThanOrEqual(1);
  });

  it('persists and clears 9-step draft answers via AiPlannerDraftService', () => {
    const draft = createDefaultAiPlannerAnswers();
    draft.startingFrom = 'Bengaluru, Karnataka';
    draft.durationDays = 4;
    draft.totalBudget = 12000;
    AiPlannerDraftService.save(draft);

    const loaded = AiPlannerDraftService.load();
    expect(loaded).not.toBeNull();
    expect(loaded?.startingFrom).toBe('Bengaluru, Karnataka');
    expect(loaded?.durationDays).toBe(4);
    expect(loaded?.totalBudget).toBe(12000);

    AiPlannerDraftService.clear();
    expect(AiPlannerDraftService.load()).toBeNull();
  });

  it('extracts structured requirements from natural language and asks only missing details', () => {
    const base = createDefaultAiPlannerAnswers();
    const res1 = extractRequirementsFromQuery(
      'Plan a 5-day temple trip from Hyderabad to Tamil Nadu under ₹8,000 using sleeper trains',
      base
    );
    expect(res1.updated.durationDays).toBe(5);
    expect(res1.updated.startingFrom).toContain('Hyderabad');
    expect(res1.updated.targetStateOrRegion).toBe('Tamil Nadu');
    expect(res1.updated.totalBudget).toBe(8000);
    expect(res1.updated.transportModes).toContain('Train');
    expect(res1.updated.trainClass).toBe('Sleeper (SL)');
    expect(res1.updated.tripTypes).toContain('Pilgrimage / Temple Tour');
    expect(res1.missingQuestions.length).toBe(0);

    // Partial query missing starting city & destination
    const res2 = extractRequirementsFromQuery('Plan a 3-day budget trip under ₹5,000', createDefaultAiPlannerAnswers());
    expect(res2.updated.durationDays).toBe(3);
    expect(res2.updated.totalBudget).toBe(5000);
    expect(res2.missingQuestions.some((q) => /destination|state/i.test(q))).toBe(true);
  });

  it('generates a real-data plan with only requested destinations and separates verified vs estimated sources', async () => {
    const answers = createDefaultAiPlannerAnswers();
    answers.startingFrom = 'Hyderabad, Telangana';
    answers.durationDays = 3;
    answers.totalBudget = 15000;
    answers.destinations = [
      {
        id: 'tirupati',
        name: 'Tirupati',
        state: 'Andhra Pradesh',
        district: 'Tirupati',
        category: 'Pilgrimage',
        coordinates: { lat: 13.6288, lng: 79.4192 },
      },
    ];

    const plan = await researchAndGeneratePlan(answers);
    expect(plan.days.length).toBe(3);
    expect(plan.days.every((d) => d.primaryDestination.name.toLowerCase().includes('tirupati'))).toBe(true);
    expect(plan.routeDistanceKm).toBeGreaterThan(0);
    expect(plan.sources.some((s) => s.kind === 'estimated')).toBe(true);
    expect(plan.sources.some((s) => s.kind === 'verified')).toBe(true);
    expect(plan.packingChecklist.length).toBeGreaterThan(0);

    // Single day regeneration keeps other days intact
    const regen = regenerateSingleAiDay(plan, 2, 'make it relaxed with local food');
    expect(regen.days[0].title).toBe(plan.days[0].title);
    expect(regen.days[1].title).toContain('Relaxed');
    expect(regen.days[2].title).toBe(plan.days[2].title);

    // Conversational modification
    const shortened = applyConversationalModification(regen, 'reduce to 2 days and switch to bus');
    expect(shortened.durationDays).toBe(2);
    expect(shortened.days.length).toBe(2);
    expect(shortened.transportMode).toBe('Bus');
  });

  it('keeps backward-compatible synchronous generateAiTripPlan working', () => {
    const plan = generateAiTripPlan('Plan a 4-day trip from Hyderabad to Tirupati under ₹10,000');
    expect(plan.days.length).toBe(4);
    expect(plan.origin).toContain('Hyderabad');
  });
});
