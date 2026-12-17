import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { CameraCaptureModal } from '@/components/modals/CameraCaptureModal';
import { India3DMapView } from '@/components/views/India3DMapView';
import { ExploreIndiaView } from '@/components/views/ExploreIndiaView';
import { CommunityView } from '@/components/views/CommunityView';

describe('NIKDHARA 2.0 — Phase 5: Camera, 3D India Map & Community', () => {
  it('1. CameraCaptureModal renders NIKDHARA Camera controls when open', () => {
    const html = renderToStaticMarkup(
      <CameraCaptureModal isOpen={true} onCaptureDataUrl={vi.fn()} onClose={vi.fn()} />
    );
    expect(html).toContain('NIKDHARA Camera');
    expect(html).toContain('Capture Photo');
    expect(html).toContain('Native Cam');
  });

  it('2. India3DMapView renders MapLibre GL 3D Bharat map with all Indian states and controls', () => {
    const html = renderToStaticMarkup(<India3DMapView notes={[]} />);
    expect(html).toContain('Bharat 3D Interactive Map');
    expect(html).toContain('All States');
    expect(html).toContain('Zoom In 3D Map');
  });

  it('2b. ExploreIndiaView renders All-India 28 States + 8 UTs destinations', () => {
    const html = renderToStaticMarkup(<ExploreIndiaView />);
    expect(html).toContain('Explore Every Corner of Bharat');
    expect(html).toContain('All States');
  });

  it('3. CommunityView renders public travel stories without exposing private user data', () => {
    const html = renderToStaticMarkup(<CommunityView currentUserName="Aarav" />);
    expect(html).toContain('NIKDHARA Community');
    expect(html).toContain('Public Travel Stories Across Bharat');
    expect(html).toContain('Your travel community starts here.');
    expect(html).not.toContain('22 Sacred Theerthams at Dawn');
  });
});
