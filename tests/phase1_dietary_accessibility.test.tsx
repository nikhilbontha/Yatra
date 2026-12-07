import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DietaryAccessibilitySelector } from '@/components/DietaryAccessibilitySelector';
import { TravelPreferencesSubScreen } from '@/components/modals/ProfileSubScreens';
import {
  ACCESSIBILITY_PREFERENCE_OPTIONS,
  DIETARY_PREFERENCE_OPTIONS,
  DIETARY_RESTRICTION_OPTIONS,
  FOOD_PREFERENCE_OPTIONS,
  createEmptyDietaryAccessibility,
  getEffectiveDietaryAccessibility,
  loadProfileDietaryAccessibility,
  matchesAccessibilityAndDietaryText,
  saveProfileDietaryAccessibility,
  saveTripDietaryOverride,
} from '@/lib/dietary-accessibility';

describe('Phase 1 — Accessibility & Dietary Preferences Verification', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('1. Defines all required Indian dietary, restriction, food, and accessibility options', () => {
    expect(DIETARY_PREFERENCE_OPTIONS).toContain('Satvik');
    expect(DIETARY_PREFERENCE_OPTIONS).toContain('Jain vegetarian');
    expect(DIETARY_PREFERENCE_OPTIONS).toContain('No onion or garlic');
    expect(DIETARY_PREFERENCE_OPTIONS).toHaveLength(10);

    expect(DIETARY_RESTRICTION_OPTIONS).toContain('Peanut allergy');
    expect(DIETARY_RESTRICTION_OPTIONS).toContain('Lactose intolerance');
    expect(DIETARY_RESTRICTION_OPTIONS).toHaveLength(9);

    expect(FOOD_PREFERENCE_OPTIONS).toContain('Andhra cuisine');
    expect(FOOD_PREFERENCE_OPTIONS).toContain('Telangana cuisine');
    expect(FOOD_PREFERENCE_OPTIONS).toContain('Temple prasadam');
    expect(FOOD_PREFERENCE_OPTIONS).toHaveLength(13);

    expect(ACCESSIBILITY_PREFERENCE_OPTIONS).toContain('Wheelchair access');
    expect(ACCESSIBILITY_PREFERENCE_OPTIONS).toContain('Assistance for elderly travellers');
    expect(ACCESSIBILITY_PREFERENCE_OPTIONS).toHaveLength(9);
  });

  it('2. Renders searchable multi-select Dietary & Accessibility selector in Profile TravelPreferencesSubScreen', () => {
    const html = renderToStaticMarkup(
      <TravelPreferencesSubScreen
        userId="test-user-p1"
        onOpenQuestionnaire={() => {}}
        showToast={() => {}}
      />
    );

    expect(html).toContain('Dietary Preferences');
    expect(html).toContain('Dietary Restrictions &amp; Allergies');
    expect(html).toContain('Food &amp; Cuisine Preferences');
    expect(html).toContain('Accessibility Preferences');
    expect(html).toContain('id="pref-accessibility"');
    expect(html).toContain('Share preferences with AI Travel Assistant');
    expect(html).toContain('Private');
    expect(html).toContain('>Reset<');
  });

  it('3. Renders DietaryAccessibilitySelector with custom note and search input', () => {
    const prefs = {
      ...createEmptyDietaryAccessibility(),
      dietaryPreferences: ['Satvik', 'No onion or garlic'],
      foodPreferences: ['Telangana cuisine', 'Temple prasadam'],
      accessibilityPreferences: ['Wheelchair access'],
      customAllergyNote: 'Peanut free',
      shareWithAiAssistant: true,
    };

    const html = renderToStaticMarkup(
      <DietaryAccessibilitySelector value={prefs} onChange={() => {}} />
    );

    expect(html).toContain('Accessibility &amp; Dietary Preferences (5 selected)');
    expect(html).toContain('Search dietary preferences...');
    expect(html).toContain('Satvik');
    expect(html).toContain('Telangana cuisine');
    expect(html).toContain('Wheelchair access');
  });

  it('4. Persists profile preferences and supports trip-specific override', async () => {
    const profilePrefs = {
      ...createEmptyDietaryAccessibility(),
      dietaryPreferences: ['Vegetarian', 'Satvik'],
      foodPreferences: ['South Indian'],
      accessibilityPreferences: ['Rest breaks'],
      customAllergyNote: 'Tree nut allergy',
      shareWithAiAssistant: false,
    };

    await saveProfileDietaryAccessibility(profilePrefs, 'u-p1');
    const loaded = loadProfileDietaryAccessibility('u-p1');
    expect(loaded.dietaryPreferences).toEqual(['Vegetarian', 'Satvik']);
    expect(loaded.customAllergyNote).toBe('Tree nut allergy');

    // Trip override replaces general profile preferences for that trip
    const tripOverride = {
      ...createEmptyDietaryAccessibility(),
      dietaryPreferences: ['Jain vegetarian'],
      foodPreferences: ['Gujarati cuisine', 'Temple prasadam'],
      accessibilityPreferences: ['Wheelchair access'],
      shareWithAiAssistant: true,
    };
    saveTripDietaryOverride('trip-123', tripOverride, 'u-p1');

    const effective = getEffectiveDietaryAccessibility('trip-123', 'u-p1');
    expect(effective.isTripOverride).toBe(true);
    expect(effective.prefs.dietaryPreferences).toEqual(['Jain vegetarian']);
    expect(effective.prefs.accessibilityPreferences).toEqual(['Wheelchair access']);

    // Clearing trip override reverts to profile default
    saveTripDietaryOverride('trip-123', null, 'u-p1');
    const reverted = getEffectiveDietaryAccessibility('trip-123', 'u-p1');
    expect(reverted.isTripOverride).toBe(false);
    expect(reverted.prefs.dietaryPreferences).toEqual(['Vegetarian', 'Satvik']);
  });

  it('5. Filters inaccessible steep climb destinations when wheelchair access is selected', () => {
    const prefs = {
      ...createEmptyDietaryAccessibility(),
      accessibilityPreferences: ['Wheelchair access'],
    };

    expect(matchesAccessibilityAndDietaryText('Flat courtyard with ramp access', prefs)).toBe(true);
    expect(matchesAccessibilityAndDietaryText('Steep climb with 1000+ steps', prefs)).toBe(false);
  });
});
