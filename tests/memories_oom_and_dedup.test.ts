import { describe, it, expect, vi, beforeEach } from 'vitest';
import { compressMediaFile, uploadOriginalMediaToServer } from '../src/lib/media-compress';
import { formatRecordForPostgres } from '../src/lib/sync';

describe('Memories OOM Protection, 200MB Limit & Chunked Upload', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('skips browser <video> decoder for videos > 5 MB to prevent Out-of-Memory crashes', async () => {
    const createElementSpy = vi.fn();
    vi.stubGlobal('document', { createElement: createElementSpy });
    // Fake a 120 MB video File without allocating 120 MB RAM
    const fakeVideo = new File(['abc'], 'VID_20260614_191410.mp4', { type: 'video/mp4' });
    Object.defineProperty(fakeVideo, 'size', { value: 120 * 1024 * 1024 });

    const result = await compressMediaFile(fakeVideo, 'balanced');
    expect(result.mediaType).toBe('video');
    expect(result.originalBytes).toBe(120 * 1024 * 1024);
    expect(result.thumbnailUrl).toMatch(/^data:image\//);
    expect(result.normalizedFile?.type).toBe('video/mp4');
  });

  it('returns lightweight placeholder immediately for > 200 MB oversized files without OOM', async () => {
    const createElementSpy = vi.fn();
    vi.stubGlobal('document', { createElement: createElementSpy });
    const oversizedVideo = new File(['abc'], 'VID_HUGE_588MB.mp4', { type: 'video/mp4' });
    Object.defineProperty(oversizedVideo, 'size', { value: 588 * 1024 * 1024 });

    const result = await compressMediaFile(oversizedVideo, 'balanced');
    expect(result.mediaType).toBe('video');
    expect(result.originalBytes).toBe(588 * 1024 * 1024);
    expect(createElementSpy).not.toHaveBeenCalled();
  });

  it('uploads files > 2 MB in 2 MB chunks sequentially instead of buffering whole file', async () => {
    const chunkCalls: string[] = [];
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      chunkCalls.push(String(url));
      return {
        ok: true,
        json: async () => ({ success: true, url: '/api/media?id=mem-1', sizeBytes: 5 * 1024 * 1024 }),
      } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    const fiveMbBuffer = new Uint8Array(5 * 1024 * 1024);
    const largeFile = new File([fiveMbBuffer], 'trip-clip.mp4', { type: 'video/mp4' });

    const res = await uploadOriginalMediaToServer('mem-1', largeFile);
    expect(res).toEqual({ url: '/api/media?id=mem-1', sizeBytes: 5 * 1024 * 1024 });
    // 5 MB split into 2 MB chunks = 3 chunks (0, 1, 2)
    expect(chunkCalls.length).toBe(3);
    expect(chunkCalls[0]).toContain('chunk=0&totalChunks=3');
    expect(chunkCalls[1]).toContain('chunk=1&totalChunks=3');
    expect(chunkCalls[2]).toContain('chunk=2&totalChunks=3');
  });

  it('sanitizes empty string dates on trips and itinerary_days to valid YYYY-MM-DD for Postgres (prevents 22007)', () => {
    const tripPayload = formatRecordForPostgres(
      'trips',
      {
        id: '00000000-0000-4000-8000-000000000004',
        title: 'June 2026 — North & East India Pilgrimage',
        origin: 'East & North India',
        destination: 'Puri • Kashi',
        startDate: '',
        endDate: '',
        createdAt: '2026-06-30T12:00:00.000Z',
      },
      'user-123'
    );
    expect(tripPayload.start_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(tripPayload.end_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(tripPayload.end_date >= tripPayload.start_date).toBe(true);

    const day1 = formatRecordForPostgres(
      'itinerary_days',
      {
        id: '00000000-0000-4000-8001-000000000001',
        tripId: '00000000-0000-4000-8000-000000000004',
        dayNumber: 1,
        date: '',
        title: 'Day 01',
      },
      'user-123'
    );
    const day2 = formatRecordForPostgres(
      'itinerary_days',
      {
        id: '00000000-0000-4000-8001-000000000002',
        tripId: '00000000-0000-4000-8000-000000000004',
        dayNumber: 2,
        date: '',
        title: 'Day 02',
      },
      'user-123'
    );
    expect(day1.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(day2.date).not.toBe(day1.date);
  });

  it('preserves memory thumbnail, Google Drive file link, and metadata across Supabase sync for other devices', async () => {
    const { formatRecordForPostgres } = await import('@/lib/sync');
    const { hydrateTripNoteFromCloud, extractDriveFileId, getMemoryThumbSrc } = await import(
      '@/lib/memories-helpers'
    );

    const payload = formatRecordForPostgres(
      'trip_notes',
      {
        id: '00000000-0000-4000-8002-000000000001',
        tripId: '00000000-0000-4000-8000-000000000004',
        dayId: '00000000-0000-4000-8001-000000000001',
        title: 'Temple Sunrise Video',
        content: 'Golden hour at the gopuram',
        category: 'Reflection',
        mediaType: 'video',
        memoryAlbum: 'temples',
        location: 'Madurai',
        dayNumber: 2,
        isFavorite: true,
        videoDuration: '00:24',
        thumbnailUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        originalMediaUrl: 'gdrive:drive_file_abc123',
        createdAt: '2026-12-07T10:00:00Z',
        updatedAt: '2026-12-07T10:00:00Z',
      },
      'user-123'
    );

    // Simulated pull on a second device using only Postgres columns
    const pulled = hydrateTripNoteFromCloud({
      id: payload.id,
      tripId: payload.trip_id,
      dayId: payload.day_id,
      title: payload.title,
      content: payload.content,
      category: payload.category,
      createdAt: payload.created_at,
      updatedAt: payload.updated_at,
    } as any);

    expect(pulled.mediaType).toBe('video');
    expect(pulled.memoryAlbum).toBe('temples');
    expect(pulled.location).toBe('Madurai');
    expect(pulled.dayNumber).toBe(2);
    expect(pulled.isFavorite).toBe(true);
    expect(pulled.videoDuration).toBe('00:24');
    expect(getMemoryThumbSrc(pulled)).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    expect(extractDriveFileId(pulled)).toBe('drive_file_abc123');
  });

  it('parses NIKDHARA_META and thumbnailUrl even when leading newline is trimmed (no caption text)', async () => {
    const { parseMemoryMeta, getMemoryThumbSrc } = await import('../src/lib/memories-helpers');
    const note = {
      id: 'mem-trim-1',
      tripId: 'trip-1',
      title: '49872',
      content: '<!--NIKDHARA_META:{"mood":"Spiritual","mediaType":"photo","thumbnailUrl":"data:image/jpeg;base64,ABC123"}-->',
      category: 'Reflection',
      createdAt: '2026-11-28T10:00:00Z',
      updatedAt: '2026-11-28T10:00:00Z',
    } as any;

    const { cleanContent, meta } = parseMemoryMeta(note);
    expect(cleanContent).toBe('');
    expect(meta.mood).toBe('Spiritual');
    expect(getMemoryThumbSrc(note)).toBe('data:image/jpeg;base64,ABC123');
  });

  it('detects HEIC and HEIF files by MIME type or extension for auto-JPEG conversion', async () => {
    const { isHeicFile } = await import('../src/lib/media-compress');
    expect(isHeicFile(new File(['x'], 'IMG_001.heic', { type: 'image/heic' }))).toBe(true);
    expect(isHeicFile(new File(['x'], 'IMG_002.HEIF', { type: '' }))).toBe(true);
    expect(isHeicFile(new File(['x'], 'IMG_003.jpg', { type: 'image/jpeg' }))).toBe(false);
  });
});
