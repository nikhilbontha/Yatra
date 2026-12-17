import { describe, expect, it } from 'vitest';
import {
  buildFreeStunRtcConfig,
  FREE_STUN_ICE_SERVERS,
} from '@/lib/community/inbox-calls-service';

describe('Phase 10: Inbox & Free STUN-only Calls', () => {
  it('configures WebRTC with free STUN servers only and zero paid TURN servers', () => {
    const cfg = buildFreeStunRtcConfig();
    const urls = (cfg.iceServers || []).flatMap((s) =>
      Array.isArray(s.urls) ? s.urls : [s.urls]
    );
    expect(urls.length).toBeGreaterThanOrEqual(2);
    expect(urls.every((u) => u.startsWith('stun:'))).toBe(true);
    expect(urls.some((u) => u.startsWith('turn:') || u.startsWith('turns:'))).toBe(false);
    expect(FREE_STUN_ICE_SERVERS[0].urls).toContain('stun:');
  });
});
