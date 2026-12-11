import { describe, expect, it } from 'vitest';
import { computePendingByCategory, formatStorageBytes } from '../src/lib/sync-storage-metrics';

describe('Sync & Storage Real Metrics', () => {
  it('formats storage bytes accurately from B to GB', () => {
    expect(formatStorageBytes(0)).toBe('0 B');
    expect(formatStorageBytes(512)).toBe('512 B');
    expect(formatStorageBytes(2048)).toBe('2.0 KB');
    expect(formatStorageBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatStorageBytes(2.5 * 1024 * 1024 * 1024)).toBe('2.50 GB');
  });

  it('categorizes pending queue operations accurately across photos, videos, documents, notes, places, and others', () => {
    const notesLookup = new Map<string, { mediaType?: string }>([
      ['note-photo-1', { mediaType: 'photo' }],
      ['note-video-1', { mediaType: 'video' }],
      ['note-story-1', { mediaType: 'story' }],
    ]);

    const result = computePendingByCategory(
      [
        { entity: 'notes', recordId: 'note-photo-1' },
        { entity: 'notes', recordId: 'note-video-1', error: 'Network timeout' },
        { entity: 'notes', recordId: 'note-story-1' },
        { entity: 'checklists', recordId: 'chk-1' },
        { entity: 'documents', recordId: 'doc-1' },
        { entity: 'places', recordId: 'plc-1' },
        { entity: 'expenses', recordId: 'exp-1' },
        { entity: 'itineraryDays', recordId: 'day-1' },
      ],
      notesLookup
    );

    expect(result.photos).toBe(1);
    expect(result.videos).toBe(1);
    expect(result.documents).toBe(1);
    expect(result.notes).toBe(2);
    expect(result.places).toBe(1);
    expect(result.others).toBe(2);
    expect(result.total).toBe(8);
    expect(result.failed).toBe(1);
  });
});
