/**
 * High-Scale Client Performance Utilities (Pagination, Bounded LRU Cache, Debounced Batching)
 * Designed to keep UI rendering <16ms and sync traffic minimal at 5L+ concurrent users.
 */

export function paginateSlice<T>(
  items: T[],
  page: number,
  pageSize = 24
): { visible: T[]; hasMore: boolean; total: number } {
  const safePage = Math.max(1, page);
  const safeSize = Math.max(1, pageSize);
  const end = safePage * safeSize;
  return {
    visible: items.slice(0, end),
    hasMore: end < items.length,
    total: items.length,
  };
}

export class BoundedLruCache<K, V> {
  private map = new Map<K, V>();
  constructor(private readonly maxEntries = 250) {}

  get(key: K): V | undefined {
    const val = this.map.get(key);
    if (val !== undefined) {
      this.map.delete(key);
      this.map.set(key, val);
    }
    return val;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) this.map.delete(oldestKey);
    }
    this.map.set(key, value);
  }

  get size(): number {
    return this.map.size;
  }
}

export function createDebouncedRunner<TArgs extends any[]>(
  fn: (...args: TArgs) => Promise<void> | void,
  delayMs = 450
): (...args: TArgs) => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (...args: TArgs) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void fn(...args);
    }, delayMs);
  };
}
