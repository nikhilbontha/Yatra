import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChecklistsView } from '@/components/views/ChecklistsView';
import { Trip } from '@/types/trip';

const JYOTIRLINGA_TRIP: Trip = {
  id: '00000000-0000-4000-8000-000000000001',
  title: '2026 Jyotirlinga Yatra',
  origin: 'Hyderabad',
  destination: 'Multiple Jyotirlingas',
  startDate: '2026-11-17',
  endDate: '2026-12-05',
  totalBudget: 10000,
  emergencyReserve: 2000,
  openingCash: 3000,
  isActive: true,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
};

const TAMIL_NADU_TRIP: Trip = {
  id: '00000000-0000-4000-8000-000000000002',
  title: '2026 Tamil Nadu Temple Yatra',
  origin: 'Madurai',
  destination: 'Kanyakumari & Rameshwaram',
  startDate: '2026-12-10',
  endDate: '2026-12-17',
  totalBudget: 15000,
  emergencyReserve: 3000,
  openingCash: 5000,
  isActive: false,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
};

describe('ChecklistsView Redesign & Trip Isolation Verification', () => {
  it('does NOT render 9:41 or 5G mock mobile status bar', () => {
    const html = renderToStaticMarkup(
      React.createElement(ChecklistsView, {
        trip: JYOTIRLINGA_TRIP,
        days: [],
        checklists: [],
        initialScreen: 'overview',
      })
    );

    expect(html).not.toContain('9:41');
    expect(html).not.toContain('5G');
  });

  it('renders Jyotirlinga Yatra with correct isolated items, 8 categories, and mockup counts', () => {
    const html = renderToStaticMarkup(
      React.createElement(ChecklistsView, {
        trip: JYOTIRLINGA_TRIP,
        days: [],
        checklists: [],
        initialScreen: 'overview',
      })
    );

    // Trip Header & Title
    expect(html).toContain('Checklists');
    expect(html).toContain('2026 Jyotirlinga Yatra');
    expect(html).toContain('17 Nov – 5 Dec 2026 | 19 Days | 19 Places');

    // Sub tabs
    expect(html).toContain('Trip Checklists');
    expect(html).toContain('Packing List');
    expect(html).toContain('Pre-Trip');
    expect(html).toContain('During Trip');
    expect(html).toContain('Post-Trip');

    // Hero Showcase Banner
    expect(html).toContain('Yatra Checklist');
    expect(html).toContain('Be fully prepared for your 19-day Jyotirlinga Yatra.');
    expect(html).toContain('68%');
    expect(html).toContain('34 Completed');
    expect(html).toContain('16 Pending');
    expect(html).toContain('50 Total Items');

    // 8 Categories Grid
    expect(html).toContain('Checklist Categories');
    expect(html).toContain('Travel Essentials');
    expect(html).toContain('12 / 14');
    expect(html).toContain('Clothing &amp; Wear');
    expect(html).toContain('6 / 8');
    expect(html).toContain('Health &amp; Medical');
    expect(html).toContain('5 / 6');
    expect(html).toContain('Documents &amp; IDs');
    expect(html).toContain('6 / 6');
    expect(html).toContain('Puja &amp; Spiritual');
    expect(html).toContain('5 / 7');
    expect(html).toContain('Tech &amp; Accessories');
    expect(html).toContain('4 / 5');
    expect(html).toContain('Safety &amp; Emergency');
    expect(html).toContain('4 / 4');
    expect(html).toContain('Food &amp; Daily Use');
    expect(html).toContain('2 / 4');

    // Default Selected Category items (Travel Essentials)
    expect(html).toContain('Backpack (40–50L)');
    expect(html).toContain('Day Bag (Small)');
    expect(html).toContain('Water Bottle (1–2 L)');
    expect(html).toContain('Power Bank (20,000 mAh)');
    expect(html).toContain('Raincoat / Poncho');
    expect(html).toContain('Travel Pillow (Optional)');

    // Overall Progress & Quick Actions
    expect(html).toContain('Overall Progress');
    expect(html).toContain('34 of 50 items completed');
    expect(html).toContain('Quick Actions');
    expect(html).toContain('Mark All Complete');
    expect(html).toContain('Reset Checklist');
    expect(html).toContain('Export / Share PDF');
    expect(html).toContain('Add Custom Item');

    // Packing Summary Footer
    expect(html).toContain('Packing Summary');
    expect(html).toContain('Category-wise packed items');
    expect(html).toContain('12/14 Travel');
    expect(html).toContain('6/8 Clothing');
    expect(html).toContain('5/6 Medical');
    expect(html).toContain('5/7 Puja');
    expect(html).toContain('4/5 Tech');
    expect(html).toContain('2/4 Food');

    // STRICT ISOLATION: Zero Tamil Nadu items in Jyotirlinga trip
    expect(html).not.toContain('Veshti / Mundu');
    expect(html).not.toContain('Rameshwaram 22 Theerthams');
    expect(html).not.toContain('Dhanushkodi beach');
    expect(html).not.toContain('Tamil Nadu');
  });

  it('renders Tamil Nadu Temple Yatra with complete trip isolation', () => {
    const html = renderToStaticMarkup(
      React.createElement(ChecklistsView, {
        trip: TAMIL_NADU_TRIP,
        days: [],
        checklists: [],
        initialScreen: 'overview',
      })
    );

    // Trip Header & Title
    expect(html).toContain('Checklists');
    expect(html).toContain('2026 Tamil Nadu Temple Yatra');
    expect(html).toContain('10 Dec – 17 Dec 2026 | 8 Days | 12 Places');

    // Hero Showcase Banner
    expect(html).toContain('Yatra Checklist');
    expect(html).toContain('Be fully prepared for your 8-day Tamil Nadu Temple Yatra.');
    expect(html).toContain('32 Total Items');

    // Tamil Nadu specific items present
    expect(html).toContain('Lightweight 25L Daypack');
    expect(html).toContain('Insulated Stainless Steel Water Bottle');

    // STRICT ISOLATION: Zero Jyotirlinga items leak into Tamil Nadu trip
    expect(html).not.toContain('19-day Jyotirlinga Yatra');
    expect(html).not.toContain('Ujjain Bhasma Aarti');
    expect(html).not.toContain('Brass Gangajal');
    expect(html).not.toContain('Shirdi/Ujjain');
  });
});
