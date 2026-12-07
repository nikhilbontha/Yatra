/**
 * Safely parses a fetch Response as JSON, returning null if the server returned
 * HTML (e.g. Capacitor SPA fallback or 404/500 HTML page) or invalid JSON.
 */
export async function safeParseJson<T = any>(res: Response): Promise<T | null> {
  try {
    if (typeof res.text !== 'function') {
      return typeof res.json === 'function' ? ((await res.json()) as T) : null;
    }
    const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
    const text = await res.text();
    const trimmed = text.trim();
    if (!trimmed) return null;
    if (
      trimmed.startsWith('<') ||
      (!contentType.includes('json') && !trimmed.startsWith('{') && !trimmed.startsWith('['))
    ) {
      return null;
    }
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}
