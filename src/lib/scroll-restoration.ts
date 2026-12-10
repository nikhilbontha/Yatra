'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';

const STORAGE_KEY = 'yatra_scroll_positions_v1';

// In-memory store survives across client-side view unmounts; mirrored to sessionStorage for page reloads.
const scrollPositions = new Map<string, number>();
let hydratedFromStorage = false;

function hydrateFromSessionStorage(): void {
  if (hydratedFromStorage || typeof window === 'undefined') return;
  hydratedFromStorage = true;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          scrollPositions.set(k, v);
        }
      }
    }
  } catch {
    // Ignore storage access errors in restricted webviews
  }
}

function persistToSessionStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, number> = {};
    // Keep at most the 80 most recent keys to avoid bloating sessionStorage
    const entries = Array.from(scrollPositions.entries()).slice(-80);
    for (const [k, v] of entries) {
      obj[k] = v;
    }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota or privacy-mode errors
  }
}

export function getWindowScrollY(): number {
  if (typeof window === 'undefined') return 0;
  return (
    window.scrollY ??
    window.pageYOffset ??
    document.documentElement?.scrollTop ??
    0
  );
}

export function setWindowScrollY(y: number): void {
  if (typeof window === 'undefined') return;
  const targetY = Math.max(0, Math.round(y));
  try {
    window.scrollTo({ top: targetY, left: 0, behavior: 'auto' });
  } catch {
    window.scrollTo(0, targetY);
  }
}

export function saveScrollPosition(key: string, y: number): void {
  if (!key || typeof window === 'undefined') return;
  hydrateFromSessionStorage();
  const safeY = Math.max(0, Math.round(y));
  scrollPositions.set(key, safeY);
  persistToSessionStorage();
}

export function getSavedScrollPosition(key: string): number | undefined {
  if (!key || typeof window === 'undefined') return undefined;
  hydrateFromSessionStorage();
  return scrollPositions.get(key);
}

export function clearScrollPosition(key: string): void {
  if (!key || typeof window === 'undefined') return;
  hydrateFromSessionStorage();
  scrollPositions.delete(key);
  persistToSessionStorage();
}

export function clearScrollPositionsByPrefix(prefix: string): void {
  if (!prefix || typeof window === 'undefined') return;
  hydrateFromSessionStorage();
  let changed = false;
  for (const key of Array.from(scrollPositions.keys())) {
    if (key.startsWith(prefix)) {
      scrollPositions.delete(key);
      changed = true;
    }
  }
  if (changed) {
    persistToSessionStorage();
  }
}

export function resetAllScrollPositionsForTests(): void {
  scrollPositions.clear();
  hydratedFromStorage = false;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}

/**
 * Restores window scroll position with a short rAF retry window so views that
 * expand asynchronously (e.g. IndexedDB data or images) still land on the
 * saved offset, cancelling immediately if the user starts scrolling manually.
 */
export function restoreWindowScroll(
  targetY: number,
  options?: { maxRetries?: number }
): () => void {
  if (typeof window === 'undefined') return () => {};
  const goal = Math.max(0, Math.round(targetY));
  if (goal === 0) {
    setWindowScrollY(0);
    return () => {};
  }

  let cancelled = false;
  let rafId = 0;
  let retries = 0;
  const maxRetries = options?.maxRetries ?? 12;

  const onUserInput = () => {
    cancelled = true;
  };
  window.addEventListener('wheel', onUserInput, { passive: true, once: true });
  window.addEventListener('touchstart', onUserInput, { passive: true, once: true });

  const apply = () => {
    if (cancelled) return;
    setWindowScrollY(goal);
    const current = getWindowScrollY();
    const maxScrollable = Math.max(
      0,
      (document.documentElement?.scrollHeight || 0) - window.innerHeight
    );
    const reachedGoal = Math.abs(current - goal) <= 4;
    if (reachedGoal || (maxScrollable >= goal && retries >= 2) || retries >= maxRetries) {
      cleanup();
      return;
    }
    retries += 1;
    rafId = window.requestAnimationFrame(apply);
  };

  const cleanup = () => {
    cancelled = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    window.removeEventListener('wheel', onUserInput);
    window.removeEventListener('touchstart', onUserInput);
  };

  rafId = window.requestAnimationFrame(apply);
  return cleanup;
}

/**
 * Restores an independently scrollable element's `scrollTop` across frames.
 */
export function restoreContainerScroll(
  el: HTMLElement | null,
  targetY: number
): () => void {
  if (!el || typeof window === 'undefined') return () => {};
  const goal = Math.max(0, Math.round(targetY));
  let cancelled = false;
  let rafId = 0;
  let retries = 0;

  const apply = () => {
    if (cancelled || !el) return;
    el.scrollTop = goal;
    const reachedGoal = Math.abs(el.scrollTop - goal) <= 4;
    const maxScrollable = Math.max(0, el.scrollHeight - el.clientHeight);
    if (goal === 0 || reachedGoal || (maxScrollable >= goal && retries >= 1) || retries >= 8) {
      return;
    }
    retries += 1;
    rafId = window.requestAnimationFrame(apply);
  };

  el.scrollTop = goal;
  rafId = window.requestAnimationFrame(apply);

  return () => {
    cancelled = true;
    if (rafId) window.cancelAnimationFrame(rafId);
  };
}

/**
 * Centralized hook for window-level scroll restoration keyed by the current route/view key.
 * - Continuously records the active key's scroll position on passive window scroll.
 * - Saves the outgoing key's position before switching keys.
 * - Restores the saved position if the incoming key was previously visited, or scrolls to top (0)
 *   for genuinely new forward navigations.
 */
export function useWindowScrollRestoration(
  routeKey: string,
  options?: { enabled?: boolean; forceResetKey?: boolean }
): void {
  const enabled = options?.enabled ?? true;
  const activeKeyRef = useRef<string>(routeKey);
  const lastKnownScrollRef = useRef<number>(0);

  // Use manual browser scroll restoration so browser Back doesn't fight our route-key restoration
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'manual';
      }
    } catch {
      // Ignore
    }
  }, []);

  // Track current window scroll passively for the active key
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    activeKeyRef.current = routeKey;

    let rafPending = false;
    const onScroll = () => {
      if (rafPending) return;
      rafPending = true;
      window.requestAnimationFrame(() => {
        rafPending = false;
        const y = getWindowScrollY();
        lastKnownScrollRef.current = y;
        saveScrollPosition(activeKeyRef.current, y);
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, [routeKey, enabled]);

  // Synchronously save previous key before paint and restore incoming key
  useLayoutEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const prevKey = activeKeyRef.current;
    if (prevKey && prevKey !== routeKey) {
      saveScrollPosition(prevKey, lastKnownScrollRef.current || getWindowScrollY());
    }
    activeKeyRef.current = routeKey;

    if (options?.forceResetKey) {
      clearScrollPosition(routeKey);
      lastKnownScrollRef.current = 0;
      setWindowScrollY(0);
      return;
    }

    const saved = getSavedScrollPosition(routeKey);
    if (typeof saved === 'number' && saved > 0) {
      lastKnownScrollRef.current = saved;
      return restoreWindowScroll(saved);
    } else {
      lastKnownScrollRef.current = 0;
      setWindowScrollY(0);
    }
  }, [routeKey, enabled, options?.forceResetKey]);
}

/**
 * Centralized hook for independently scrollable containers (e.g. ProfileModal, drawers, nested panes).
 * Preserves each sub-screen's scrollTop independently even when they share one scroll container.
 */
export function useContainerScrollRestoration(
  containerRef: React.RefObject<HTMLElement | null>,
  subKey: string,
  options?: { enabled?: boolean; clearPrefixOnClose?: string }
): void {
  const enabled = options?.enabled ?? true;
  const activeKeyRef = useRef<string>(subKey);
  const lastKnownScrollRef = useRef<number>(0);

  // Track scrollTop passively inside the container
  useEffect(() => {
    const el = containerRef.current;
    if (!enabled || !el) return;
    activeKeyRef.current = subKey;

    const onScroll = () => {
      const y = el.scrollTop;
      lastKnownScrollRef.current = y;
      saveScrollPosition(activeKeyRef.current, y);
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
    };
  }, [containerRef, subKey, enabled]);

  // Clear sub-screen scroll cache when modal/drawer closes if requested
  useEffect(() => {
    if (!enabled && options?.clearPrefixOnClose) {
      clearScrollPositionsByPrefix(options.clearPrefixOnClose);
    }
  }, [enabled, options?.clearPrefixOnClose]);

  // Save outgoing subKey and restore incoming subKey's scrollTop
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!enabled || !el) return;

    const prevKey = activeKeyRef.current;
    if (prevKey && prevKey !== subKey) {
      saveScrollPosition(prevKey, lastKnownScrollRef.current);
    }
    activeKeyRef.current = subKey;

    const saved = getSavedScrollPosition(subKey);
    const target = typeof saved === 'number' && saved > 0 ? saved : 0;
    lastKnownScrollRef.current = target;
    return restoreContainerScroll(el, target);
  }, [containerRef, subKey, enabled]);
}

