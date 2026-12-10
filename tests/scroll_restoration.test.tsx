import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  clearScrollPosition,
  clearScrollPositionsByPrefix,
  getSavedScrollPosition,
  resetAllScrollPositionsForTests,
  restoreContainerScroll,
  restoreWindowScroll,
  saveScrollPosition,
} from '@/lib/scroll-restoration';

describe('Centralized Scroll Restoration', () => {
  const originalWindow = (globalThis as any).window;
  const originalDocument = (globalThis as any).document;

  let currentScrollY = 0;
  let sessionStore = new Map<string, string>();
  let windowListeners = new Map<string, Set<EventListener>>();

  beforeEach(() => {
    resetAllScrollPositionsForTests();
    currentScrollY = 0;
    sessionStore = new Map<string, string>();
    windowListeners = new Map<string, Set<EventListener>>();

    (globalThis as any).document = {
      documentElement: {
        scrollTop: 0,
        scrollHeight: 3000,
      },
    };

    (globalThis as any).window = {
      get scrollY() {
        return currentScrollY;
      },
      get pageYOffset() {
        return currentScrollY;
      },
      innerHeight: 800,
      history: {
        scrollRestoration: 'auto',
      },
      sessionStorage: {
        getItem: (k: string) => sessionStore.get(k) ?? null,
        setItem: (k: string, v: string) => {
          sessionStore.set(k, String(v));
        },
        removeItem: (k: string) => {
          sessionStore.delete(k);
        },
      },
      scrollTo: vi.fn((arg1: any, arg2?: any) => {
        if (typeof arg1 === 'object' && arg1 !== null && typeof arg1.top === 'number') {
          currentScrollY = arg1.top;
        } else if (typeof arg2 === 'number') {
          currentScrollY = arg2;
        }
      }),
      requestAnimationFrame: vi.fn((cb: FrameRequestCallback) => {
        cb(0);
        return 1;
      }),
      cancelAnimationFrame: vi.fn(),
      addEventListener: vi.fn((type: string, fn: EventListener) => {
        if (!windowListeners.has(type)) windowListeners.set(type, new Set());
        windowListeners.get(type)!.add(fn);
      }),
      removeEventListener: vi.fn((type: string, fn: EventListener) => {
        windowListeners.get(type)?.delete(fn);
      }),
    };
  });

  afterEach(() => {
    (globalThis as any).window = originalWindow;
    (globalThis as any).document = originalDocument;
  });

  it('persists, restores, and clears scroll positions by key and prefix', () => {
    saveScrollPosition('app:my-trips:home', 640);
    saveScrollPosition('app:workspace:trip1:more:notes', 910);
    saveScrollPosition('profile:home', 520);

    expect(getSavedScrollPosition('app:my-trips:home')).toBe(640);
    expect(getSavedScrollPosition('app:workspace:trip1:more:notes')).toBe(910);
    expect(getSavedScrollPosition('profile:home')).toBe(520);

    // Clearing a single forward subscreen keeps parent keys intact
    clearScrollPosition('profile:help');
    expect(getSavedScrollPosition('profile:home')).toBe(520);

    // Closing a modal clears its prefix without touching main app keys
    clearScrollPositionsByPrefix('profile:');
    expect(getSavedScrollPosition('profile:home')).toBeUndefined();
    expect(getSavedScrollPosition('app:my-trips:home')).toBe(640);
    expect(getSavedScrollPosition('app:workspace:trip1:more:notes')).toBe(910);
  });

  it('restores window scroll position for previously visited routes and resets for new ones', () => {
    saveScrollPosition('app:workspace:trip1:itinerary:list:itinerary', 840);
    const saved = getSavedScrollPosition('app:workspace:trip1:itinerary:list:itinerary');
    expect(saved).toBe(840);

    const cancel = restoreWindowScroll(saved!);
    expect(currentScrollY).toBe(840);
    cancel();

    // New forward route has no saved scroll -> starts at 0
    expect(getSavedScrollPosition('app:workspace:trip1:itinerary:details:day-3')).toBeUndefined();
    const cancelNew = restoreWindowScroll(0);
    expect(currentScrollY).toBe(0);
    cancelNew();
  });

  it('restores independent container scrollTop (e.g. Profile -> Help/Settings -> Back)', () => {
    const fakeContainer = {
      scrollTop: 0,
      scrollHeight: 1200,
      clientHeight: 400,
    } as unknown as HTMLElement;

    // Scroll Profile home to bottom (540)
    fakeContainer.scrollTop = 540;
    saveScrollPosition('profile:home', fakeContainer.scrollTop);

    // Forward to Help -> starts at 0
    const c1 = restoreContainerScroll(fakeContainer, 0);
    expect(fakeContainer.scrollTop).toBe(0);
    c1();

    // Back to Profile home -> restores 540
    const savedHome = getSavedScrollPosition('profile:home') ?? 0;
    const c2 = restoreContainerScroll(fakeContainer, savedHome);
    expect(fakeContainer.scrollTop).toBe(540);
    c2();
  });
});
