import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { LANGUAGE_OPTIONS, t } from '@/lib/i18n';
import { GroupsView, computeGroupSettlements } from '@/components/views/GroupsView';
import { generateAiTripPlan } from '@/lib/ai-planner';
import { AiAssistantView } from '@/components/views/AiAssistantView';
import {
  AdminPortalView,
  BookingHubView,
  SafetySosView,
  TravelLifeView,
} from '@/components/views/V2EcosystemViews';
import { TAMIL_NADU_2026_TRIP } from '@/lib/tamil-nadu-2026-seed';

describe('NIKDHARA V2.0 — Phases 5, 11–17: Multilingual, Groups, AI Planner, Safety & Admin', () => {
  it('1. Multilingual India supports 9 Indian languages with native scripts', () => {
    expect(LANGUAGE_OPTIONS).toHaveLength(9);
    expect(t('myTrips', 'te')).toBe('నా యాత్రలు');
    expect(t('myTrips', 'hi')).toBe('मेरी यात्राएँ');
    expect(t('myTrips', 'ta')).toBe('என் பயணங்கள்');
    expect(t('myTrips', 'kn')).toBe('ನನ್ನ ಪ್ರವಾಸಗಳು');
    expect(t('myTrips', 'ml')).toBe('എന്റെ യാത്രകൾ');
    expect(t('myTrips', 'bn')).toBe('আমার ভ্রমণ');
    expect(t('myTrips', 'mr')).toBe('माझ्या सहली');
    expect(t('myTrips', 'gu')).toBe('મારી મુસાફરી');
  });

  it('2. Private Travel Groups computes exact expense splits & renders group workspace', () => {
    const balances = computeGroupSettlements(
      [
        { id: 'u1', name: 'Nikhil', email: 'n@a.com', role: 'Owner' },
        { id: 'u2', name: 'Karthik', email: 'k@a.com', role: 'Member' },
      ],
      [
        {
          id: 'e1',
          title: 'Hotel',
          amount: 3000,
          paidById: 'u1',
          splitMemberIds: ['u1', 'u2'],
          settled: false,
        },
      ]
    );
    expect(balances.find((b) => b.memberId === 'u1')?.netBalance).toBe(1500);
    expect(balances.find((b) => b.memberId === 'u2')?.netBalance).toBe(-1500);

    const html = renderToStaticMarkup(<GroupsView currentUserName="Nikhil" />);
    expect(html).toContain('Private Travel Groups');
    expect(html).toContain('Shared Expense Split');
  });

  it('3. AI Travel Assistant builds verified 5-day Tamil Nadu temple plan', () => {
    const plan = generateAiTripPlan(
      'Plan a 5-day budget trip from Hyderabad to Tamil Nadu covering temples'
    );
    expect(plan.durationDays).toBe(5);
    expect(plan.origin).toBe('Hyderabad');
    expect(plan.destination).toBe('Tamil Nadu');
    expect(plan.budgetTier).toBe('Budget');
    expect(plan.days).toHaveLength(5);

    const html = renderToStaticMarkup(<AiAssistantView />);
    expect(html).toContain('NIKDHARA AI Travel Assistant');
    expect(html).toContain('Save to My Trips');
  });

  it('4. Safety SOS, Booking Hub, My Travel Life & Admin Portal render cleanly', () => {
    const safetyHtml = renderToStaticMarkup(<SafetySosView />);
    expect(safetyHtml).toContain('National SOS: 112');

    const bookingHtml = renderToStaticMarkup(<BookingHubView />);
    expect(bookingHtml).toContain('IRCTC Official Trains');

    const lifeHtml = renderToStaticMarkup(
      <TravelLifeView trips={[TAMIL_NADU_2026_TRIP]} notes={[]} />
    );
    expect(lifeHtml).toContain('My Travel Life');

    const adminHtml = renderToStaticMarkup(<AdminPortalView />);
    expect(adminHtml).toContain('Zero Private Memory Access');
  });
});
