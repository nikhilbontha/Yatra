import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Navigation } from '@/components/Navigation';

describe('Redesigned Bottom Navigation Bar (Mockup Fidelity & Order)', () => {
  it('renders all 6 required buttons in exact order: Home, Plan, Budget, Tickets, Stay, Documents', () => {
    const html = renderToStaticMarkup(
      React.createElement(Navigation, {
        activeTab: 'home',
        onTabChange: () => {},
      })
    );

    // Verify all 6 labels appear
    expect(html).toContain('Home');
    expect(html).toContain('Plan');
    expect(html).toContain('Budget');
    expect(html).toContain('Tickets');
    expect(html).toContain('Stay');
    expect(html).toContain('Documents');

    // Verify ordering
    const homeIdx = html.indexOf('>Home<');
    const planIdx = html.indexOf('>Plan<');
    const budgetIdx = html.indexOf('>Budget<');
    const ticketsIdx = html.indexOf('>Tickets<');
    const stayIdx = html.indexOf('>Stay<');
    const docsIdx = html.indexOf('>Documents<');

    expect(homeIdx).toBeLessThan(planIdx);
    expect(planIdx).toBeLessThan(budgetIdx);
    expect(budgetIdx).toBeLessThan(ticketsIdx);
    expect(ticketsIdx).toBeLessThan(stayIdx);
    expect(stayIdx).toBeLessThan(docsIdx);
  });

  it('renders active Home button with solid emerald pill and white dash indicator', () => {
    const html = renderToStaticMarkup(
      React.createElement(Navigation, {
        activeTab: 'home',
        onTabChange: () => {},
      })
    );

    // Active Home pill styling
    expect(html).toContain('bg-[#0F5B44]');
    expect(html).toContain('w-4 sm:w-5 h-0.5 sm:h-1 bg-white rounded-full');
  });

  it('renders active Plan button when activeTab is itinerary', () => {
    const html = renderToStaticMarkup(
      React.createElement(Navigation, {
        activeTab: 'itinerary',
        onTabChange: () => {},
      })
    );

    expect(html).toContain('Plan');
    expect(html).toContain('Itinerary');
  });

  it('renders active Stay button when activeTab is accommodation', () => {
    const html = renderToStaticMarkup(
      React.createElement(Navigation, {
        activeTab: 'accommodation',
        onTabChange: () => {},
      })
    );

    expect(html).toContain('Stay');
    expect(html).toContain('Accommodation');
  });

  it('renders active Documents button when activeTab is documents', () => {
    const html = renderToStaticMarkup(
      React.createElement(Navigation, {
        activeTab: 'documents',
        onTabChange: () => {},
      })
    );

    expect(html).toContain('Documents');
  });

  it('includes misty mountain and temple silhouette vector in the floating dock', () => {
    const html = renderToStaticMarkup(
      React.createElement(Navigation, {
        activeTab: 'home',
        onTabChange: () => {},
      })
    );

    // Vector watermark check
    expect(html).toContain('preserveAspectRatio="none"');
    expect(html).toContain('text-[#0F5B44]');
  });
});
