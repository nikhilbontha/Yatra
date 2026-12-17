import { describe, expect, it } from 'vitest';
import { isWithinQuietHours, DEFAULT_NOTIF_PREFS } from '@/lib/community/notifications-service';
import { filterTextWithHiddenWords } from '@/lib/community/settings-privacy-service';

describe('Phases 11-14: Notifications, Privacy & Safety', () => {
  it('evaluates quiet hours overnight window accurately', () => {
    const prefs = { ...DEFAULT_NOTIF_PREFS, quietHoursEnabled: true, quietStart: '22:00', quietEnd: '07:00' };
    const night = new Date('2026-12-17T23:30:00');
    const noon = new Date('2026-12-17T12:00:00');
    expect(isWithinQuietHours(prefs, night)).toBe(true);
    expect(isWithinQuietHours(prefs, noon)).toBe(false);
  });

  it('filters comments/captions containing hidden words case-insensitively', () => {
    expect(filterTextWithHiddenWords('Check this SCAM link!', ['scam', 'spam'])).toBe(true);
    expect(filterTextWithHiddenWords('Beautiful sunrise at Varanasi ghats', ['scam', 'spam'])).toBe(false);
  });
});
