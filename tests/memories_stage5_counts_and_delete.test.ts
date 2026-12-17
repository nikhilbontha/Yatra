import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  computeMemoryStats,
  groupMemoriesByDay,
  hasActualMediaAttachment,
  inferMediaType,
} from '@/lib/memories-helpers';
import { applyRealtimeChangeToLocal } from '@/lib/realtime';
import { scopeStorageKey, setActiveUserId } from '@/lib/user-isolation';
import type { ItineraryDay, TripNote } from '@/types/trip';

describe('Stage 5 — Memories Accurate Counting & Deleted Media Anti-Resurrection', () => {
  const userId = 'c1fa11ad-f348-45bb-a8bd-d7660a9f2118';

  beforeEach(() => {
    const ls: Record<string, string> = {};
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (k in ls ? ls[k] : null),
      setItem: (k: string, v: string) => {
        ls[k] = String(v);
      },
      removeItem: (k: string) => {
        delete ls[k];
      },
    });
    setActiveUserId(userId);
  });

  it('does not count orphaned mediaType=photo/video rows with no actual media as photos or videos', () => {
    const notes: TripNote[] = [
      // Dead photo metadata whose media was deleted/purged
      {
        id: 'n1',
        tripId: 't1',
        title: 'Deleted photo metadata',
        content: 'Caption only',
        category: 'General',
        mediaType: 'photo',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      // Dead video metadata with blob: URL (unusable across sessions)
      {
        id: 'n2',
        tripId: 't1',
        title: 'Dead blob video',
        content: 'Video note',
        category: 'General',
        mediaType: 'video',
        mediaDataUrl: 'blob:http://localhost:3000/123',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      // Real Google Drive photo
      {
        id: 'n3',
        tripId: 't1',
        title: 'Drive Photo',
        content: 'Temple view',
        category: 'General',
        mediaType: 'photo',
        originalMediaUrl: 'gdrive:1AbCDefGhIjKlMnOp',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      // Real video
      {
        id: 'n4',
        tripId: 't1',
        title: 'Aarti Video',
        content: 'Evening aarti',
        category: 'General',
        mediaType: 'video',
        mediaDataUrl: 'data:video/mp4;base64,AAAA',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      // Valid text-only memory
      {
        id: 'n5',
        tripId: 't1',
        title: 'Journal Entry',
        content: 'Wonderful darshan today.',
        category: 'General',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      // Trashed photo (must not be counted in active totals)
      {
        id: 'n6',
        tripId: 't1',
        title: 'Trashed Photo',
        content: 'Deleted',
        category: 'General',
        mediaType: 'photo',
        thumbnailUrl: 'data:image/jpeg;base64,/9j/',
        localDeleted: true,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    expect(hasActualMediaAttachment(notes[0])).toBe(false);
    expect(inferMediaType(notes[0])).toBe('story');
    expect(hasActualMediaAttachment(notes[1])).toBe(false);
    expect(inferMediaType(notes[1])).toBe('story');
    expect(hasActualMediaAttachment(notes[2])).toBe(true);
    expect(inferMediaType(notes[2])).toBe('photo');

    const stats = computeMemoryStats(notes);
    expect(stats).toEqual({
      total: 3,
      photos: 1,
      videos: 1,
      withMedia: 2,
      textOnly: 1,
      trashed: 1,
    });
  });

  it('does not match every note to every day when dayNumber is undefined', () => {
    const days = [
      { id: 'd1', tripId: 't1', date: '2026-06-01', title: 'Day 1', tasks: [] },
      { id: 'd2', tripId: 't1', date: '2026-06-02', title: 'Day 2', tasks: [] },
    ] as unknown as ItineraryDay[];
    const notes: TripNote[] = [
      {
        id: 'n-day1',
        tripId: 't1',
        dayId: 'd1',
        title: 'Day 1 Photo',
        content: '',
        category: 'General',
        mediaType: 'photo',
        originalMediaUrl: 'gdrive:abc123',
        date: '2026-06-01',
        createdAt: '2026-06-01T00:00:00Z',
        updatedAt: '2026-06-01T00:00:00Z',
      },
    ];
    const grouped = groupMemoriesByDay(notes, days);
    expect(grouped[0].memories).toHaveLength(1);
    expect(grouped[1].memories).toHaveLength(0);
  });

  it('blocks stale Realtime trip_notes updates from resurrecting permanently deleted media', async () => {
    const deletedId = 'deleted-photo-note-1';
    localStorage.setItem(scopeStorageKey('yatra_deleted_note_ids', userId), JSON.stringify([deletedId]));

    const evt = await applyRealtimeChangeToLocal('trip_notes', {
      eventType: 'INSERT',
      new: {
        id: deletedId,
        trip_id: 't1',
        title: 'Old Photo',
        content: 'Resurrected',
        media_type: 'photo',
        updated_at: new Date().toISOString(),
      },
    });
    expect(evt.applied).toBe(false);
  });
});
