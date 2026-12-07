import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProfileModal } from '@/components/modals/ProfileModal';

describe('Phase 2 — Profile Navigation State Regression Suite', () => {
  it('1. Renders Profile overview by default when opened without initialSection', () => {
    const html = renderToStaticMarkup(
      <ProfileModal isOpen={true} onClose={() => {}} />
    );

    expect(html).toContain('Personal Information');
    expect(html).toContain('My Travel Preferences');
    expect(html).toContain('Connected Devices');
    expect(html).toContain('aria-label="Close Profile"');
  });

  it('2. Supports explicit deep-link initialSection when requested', () => {
    const html = renderToStaticMarkup(
      <ProfileModal isOpen={true} initialSection="personal" onClose={() => {}} />
    );

    expect(html).toContain('aria-label="Back to Profile Home"');
    expect(html).toContain('Full Name *');
    expect(html).toContain('Save Personal Information');
  });

  it('3. Renders nothing when closed (isOpen=false)', () => {
    const html = renderToStaticMarkup(
      <ProfileModal isOpen={false} initialSection="personal" onClose={() => {}} />
    );

    expect(html).toBe('');
  });
});
