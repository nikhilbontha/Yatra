import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import os from 'os';

export const dynamic = 'force-dynamic';

// Store sync data in os.tmpdir() to prevent Next.js / Turbopack file watcher from triggering full page reloads
const SYNC_DIR = path.join(os.tmpdir(), 'yatra-local-sync');
const SYNC_FILE = path.join(SYNC_DIR, 'sync-store.json');

interface UserProfileSync {
  userName?: string;
  userBio?: string;
  userEmail?: string;
  userAvatar?: string;
  offlineAccess?: boolean;
  updatedAt: string;
}

interface TripSyncData {
  trip?: any;
  itineraryDays?: any[];
  itineraryItems?: any[];
  expenses: any[];
  accommodations: any[];
  transportLegs: any[];
  documents: any[];
  notes: any[];
  checklists: any[];
  places: any[];
  deletedStayIds: string[];
  deletedTransportIds: string[];
  deletedExpenseIds: string[];
  deletedNoteIds?: string[];
  lastUpdated: string;
}

interface LocalSyncStore {
  version: number;
  lastUpdated: string;
  profile?: UserProfileSync;
  deletedTripIds?: string[];
  trips: Record<string, TripSyncData>;
}

let memoryStore: LocalSyncStore | null = null;
let lastFileMtime: number = 0;

function stripHeavyNoteMedia(note: any): { note: any; changed: boolean } {
  if (!note || typeof note !== 'object') return { note, changed: false };
  let changed = false;
  const clean = { ...note };
  if (
    clean.mediaDataUrl &&
    (clean.originalMediaUrl ||
      (typeof clean.mediaDataUrl === 'string' &&
        (clean.mediaDataUrl.startsWith('data:video/') || clean.mediaDataUrl.length > 150000)))
  ) {
    clean.mediaDataUrl = undefined;
    changed = true;
  }
  if (
    clean.thumbnailUrl &&
    typeof clean.thumbnailUrl === 'string' &&
    (clean.thumbnailUrl.startsWith('data:video/') || clean.thumbnailUrl.length > 100000)
  ) {
    clean.thumbnailUrl = undefined;
    changed = true;
  }
  if (Array.isArray(clean.photos)) {
    const filtered = clean.photos.filter(
      (p: any) => typeof p === 'string' && !p.startsWith('data:video/') && p.length <= 150000
    );
    if (filtered.length !== clean.photos.length) {
      clean.photos = filtered;
      changed = true;
    }
  }
  return { note: clean, changed };
}

function loadSyncStore(): LocalSyncStore {
  try {
    if (fs.existsSync(SYNC_FILE)) {
      const stats = fs.statSync(SYNC_FILE);
      if (stats.mtimeMs !== lastFileMtime || !memoryStore) {
        const raw = fs.readFileSync(SYNC_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as LocalSyncStore;
        let compacted = false;
        if (parsed && typeof parsed === 'object' && parsed.trips) {
          for (const tripBucket of Object.values(parsed.trips)) {
            if (Array.isArray(tripBucket?.notes)) {
              tripBucket.notes = tripBucket.notes.map((n) => {
                const res = stripHeavyNoteMedia(n);
                if (res.changed) compacted = true;
                return res.note;
              });
            }
          }
        }
        memoryStore = parsed;
        lastFileMtime = stats.mtimeMs;
        if (compacted && memoryStore) {
          saveSyncStore(memoryStore);
        }
      }
      if (memoryStore && typeof memoryStore === 'object' && memoryStore.trips) {
        return memoryStore;
      }
    }
  } catch (err) {
    console.warn('[LocalSync] Error reading sync-store.json:', err);
  }

  if (!memoryStore) {
    memoryStore = {
      version: 1,
      lastUpdated: new Date().toISOString(),
      trips: {},
    };
  }
  return memoryStore;
}

function saveSyncStore(store: LocalSyncStore): void {
  memoryStore = store;
  try {
    if (!fs.existsSync(SYNC_DIR)) {
      fs.mkdirSync(SYNC_DIR, { recursive: true });
    }
    const tmpFile = `${SYNC_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(store), 'utf-8');
    fs.renameSync(tmpFile, SYNC_FILE);
    const stats = fs.statSync(SYNC_FILE);
    lastFileMtime = stats.mtimeMs;
  } catch (err) {
    console.warn('[LocalSync] Error saving sync-store.json:', err);
  }
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const tripId = searchParams.get('tripId') || '00000000-0000-4000-8000-000000000001';
  const since = searchParams.get('since');

  const store = loadSyncStore();
  const tripData = store.trips[tripId];
  const allTrips = Object.values(store.trips)
    .map((t) => t.trip)
    .filter(Boolean);

  const profileTime = store.profile?.updatedAt ? new Date(store.profile.updatedAt).getTime() : 0;
  const tripTime = tripData?.lastUpdated ? new Date(tripData.lastUpdated).getTime() : 0;
  const storeTime = store.lastUpdated ? new Date(store.lastUpdated).getTime() : 0;
  const latestTime = Math.max(profileTime, tripTime, storeTime);
  const latestIso = latestTime > 0 ? new Date(latestTime).toISOString() : store.lastUpdated;

  if (!tripData && !store.profile && allTrips.length === 0) {
    return NextResponse.json(
      {
        updated: false,
        hasServerData: false,
        serverTime: new Date().toISOString(),
        lastUpdated: store.lastUpdated,
        message: 'No server data recorded yet for this trip',
      },
      { headers: CORS_HEADERS }
    );
  }

  // If client's timestamp is equal to or newer than server's latest update time, return not updated
  if (since && latestTime > 0) {
    const sinceTime = new Date(since).getTime();
    if (!isNaN(sinceTime) && sinceTime >= latestTime) {
      return NextResponse.json(
        {
          updated: false,
          hasServerData: Boolean(tripData || store.profile),
          serverTime: new Date().toISOString(),
          lastUpdated: latestIso,
        },
        { headers: CORS_HEADERS }
      );
    }
  }

  return NextResponse.json(
    {
      updated: true,
      hasServerData: Boolean(tripData || store.profile),
      serverTime: new Date().toISOString(),
      lastUpdated: latestIso,
      data: tripData || null,
      profile: store.profile || null,
      deletedTripIds: store.deletedTripIds || [],
      allTrips,
    },
    { headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const tripId = body.tripId || '00000000-0000-4000-8000-000000000001';
    const store = loadSyncStore();
    const now = new Date().toISOString();

    // 0. Handle profile-only or bundled profile updates
    if (body.profile && typeof body.profile === 'object') {
      const incoming = body.profile as UserProfileSync;
      const incomingTs = incoming.updatedAt ? new Date(incoming.updatedAt).getTime() : Date.now();
      const existingTs = store.profile?.updatedAt ? new Date(store.profile.updatedAt).getTime() : 0;
      if (!store.profile || incomingTs >= existingTs) {
        store.profile = {
          ...(store.profile || {}),
          ...incoming,
          updatedAt: incoming.updatedAt || now,
        };
      }
      if (!body.tripId && !body.fullData && !body.delta && !body.change) {
        store.lastUpdated = now;
        saveSyncStore(store);
        return NextResponse.json(
          {
            success: true,
            serverTime: now,
            lastUpdated: now,
          },
          { headers: CORS_HEADERS }
        );
      }
    }

    if (!store.trips[tripId]) {
      store.trips[tripId] = {
        itineraryDays: [],
        itineraryItems: [],
        expenses: [],
        accommodations: [],
        transportLegs: [],
        documents: [],
        notes: [],
        checklists: [],
        places: [],
        deletedStayIds: [],
        deletedTransportIds: [],
        deletedExpenseIds: [],
        lastUpdated: now,
      };
    }

    const current = store.trips[tripId];

    // Helper: merge array by ID preserving newer items
    const mergeEntities = (existingArr: any[], incomingArr: any[], deletedIds: string[] = []) => {
      const map = new Map<string, any>();
      for (const item of existingArr || []) {
        if (item && item.id && !deletedIds.includes(item.id)) map.set(item.id, item);
      }
      for (const item of incomingArr || []) {
        if (item && item.id && !deletedIds.includes(item.id)) {
          const old = map.get(item.id);
          if (!old || !old.updatedAt || (item.updatedAt && item.updatedAt >= old.updatedAt)) {
            map.set(item.id, item);
          }
        }
      }
      return Array.from(map.values());
    };

    // 1. Merge full dataset (bulk sync)
    if (body.fullData) {
      const fd = body.fullData;

      // Merge Trip settings preserving non-zero budgets
      if (fd.trip) {
        current.trip = {
          ...(current.trip || {}),
          ...fd.trip,
          totalBudget: fd.trip.totalBudget !== undefined ? fd.trip.totalBudget : (current.trip?.totalBudget || 0),
          totalUpiAmount: fd.trip.totalUpiAmount !== undefined ? fd.trip.totalUpiAmount : current.trip?.totalUpiAmount,
          emergencyReserve: fd.trip.emergencyReserve !== undefined ? fd.trip.emergencyReserve : current.trip?.emergencyReserve,
          openingCash: fd.trip.openingCash !== undefined ? fd.trip.openingCash : current.trip?.openingCash,
          updatedAt: fd.trip.updatedAt || now,
        };
      }

      // Merge deleted tombstones
      if (Array.isArray(fd.deletedStayIds)) {
        current.deletedStayIds = Array.from(new Set([...(current.deletedStayIds || []), ...fd.deletedStayIds]));
      }
      if (Array.isArray(fd.deletedTransportIds)) {
        current.deletedTransportIds = Array.from(new Set([...(current.deletedTransportIds || []), ...fd.deletedTransportIds]));
      }
      if (Array.isArray(fd.deletedExpenseIds)) {
        current.deletedExpenseIds = Array.from(new Set([...(current.deletedExpenseIds || []), ...fd.deletedExpenseIds]));
      }

      // Merge entity collections
      if (Array.isArray(fd.accommodations)) {
        current.accommodations = mergeEntities(current.accommodations, fd.accommodations, current.deletedStayIds);
      }
      if (Array.isArray(fd.transportLegs)) {
        current.transportLegs = mergeEntities(current.transportLegs, fd.transportLegs, current.deletedTransportIds);
      }
      if (Array.isArray(fd.expenses)) {
        current.expenses = mergeEntities(current.expenses, fd.expenses, current.deletedExpenseIds);
      }
      if (Array.isArray(fd.documents)) {
        current.documents = mergeEntities(current.documents, fd.documents);
      }
      if (Array.isArray(fd.notes)) {
        const cleanNotes = fd.notes.map((n: any) => stripHeavyNoteMedia(n).note);
        current.notes = mergeEntities(current.notes, cleanNotes, current.deletedNoteIds || []);
      }
      if (Array.isArray(fd.checklists)) {
        current.checklists = mergeEntities(current.checklists, fd.checklists);
      }
      if (Array.isArray(fd.places)) {
        current.places = mergeEntities(current.places, fd.places);
      }
      if (Array.isArray(fd.itineraryDays)) {
        current.itineraryDays = mergeEntities(current.itineraryDays || [], fd.itineraryDays);
      }
      if (Array.isArray(fd.itineraryItems)) {
        current.itineraryItems = mergeEntities(current.itineraryItems || [], fd.itineraryItems);
      }
    }

    // 2. Merge single delta / change
    const delta = body.delta || (body.change ? {
      entity: body.change.entity,
      action: body.change.action,
      item: body.change.record,
      id: typeof body.change.record === 'string' ? body.change.record : body.change.record?.id,
    } : null);

    if (delta) {
      const { entity, action, item, id } = delta;

      if (entity === 'accommodations') {
        if (action === 'delete') {
          current.accommodations = (current.accommodations || []).filter(x => x.id !== id);
          if (id && !current.deletedStayIds.includes(id)) current.deletedStayIds.push(id);
        } else if (item && item.id) {
          const idx = (current.accommodations || []).findIndex(x => x.id === item.id);
          if (idx >= 0) current.accommodations[idx] = item;
          else current.accommodations.push(item);
          current.deletedStayIds = (current.deletedStayIds || []).filter(x => x !== item.id);
        }
      } else if (entity === 'transportLegs') {
        if (action === 'delete') {
          current.transportLegs = (current.transportLegs || []).filter(x => x.id !== id);
          if (id && !current.deletedTransportIds.includes(id)) current.deletedTransportIds.push(id);
        } else if (item && item.id) {
          const idx = (current.transportLegs || []).findIndex(x => x.id === item.id);
          if (idx >= 0) current.transportLegs[idx] = item;
          else current.transportLegs.push(item);
          current.deletedTransportIds = (current.deletedTransportIds || []).filter(x => x !== item.id);
        }
      } else if (entity === 'expenses') {
        if (action === 'delete') {
          current.expenses = (current.expenses || []).filter(x => x.id !== id);
          if (id && !current.deletedExpenseIds.includes(id)) current.deletedExpenseIds.push(id);
        } else if (item && item.id) {
          const idx = (current.expenses || []).findIndex(x => x.id === item.id);
          if (idx >= 0) current.expenses[idx] = item;
          else current.expenses.push(item);
          current.deletedExpenseIds = (current.deletedExpenseIds || []).filter(x => x !== item.id);
        }
      } else if (entity === 'documents') {
        if (action === 'delete') {
          current.documents = (current.documents || []).filter(x => x.id !== id);
        } else if (item && item.id) {
          const idx = (current.documents || []).findIndex(x => x.id === item.id);
          if (idx >= 0) current.documents[idx] = item;
          else current.documents.push(item);
        }
      } else if (entity === 'notes') {
        if (action === 'delete') {
          current.notes = (current.notes || []).filter(x => x.id !== id);
          if (!current.deletedNoteIds) current.deletedNoteIds = [];
          if (id && !current.deletedNoteIds.includes(id)) current.deletedNoteIds.push(id);
        } else if (item && item.id) {
          const cleanItem = stripHeavyNoteMedia(item).note;
          const idx = (current.notes || []).findIndex(x => x.id === cleanItem.id);
          if (idx >= 0) current.notes[idx] = cleanItem;
          else current.notes.push(cleanItem);
          if (Array.isArray(current.deletedNoteIds)) {
            current.deletedNoteIds = current.deletedNoteIds.filter(x => x !== cleanItem.id);
          }
        }
      } else if (entity === 'checklists') {
        if (action === 'delete') {
          current.checklists = (current.checklists || []).filter(x => x.id !== id);
        } else if (item && item.id) {
          const idx = (current.checklists || []).findIndex(x => x.id === item.id);
          if (idx >= 0) current.checklists[idx] = item;
          else current.checklists.push(item);
        }
      } else if (entity === 'places') {
        if (action === 'delete') {
          current.places = (current.places || []).filter(x => x.id !== id);
        } else if (item && item.id) {
          const idx = (current.places || []).findIndex(x => x.id === item.id);
          if (idx >= 0) current.places[idx] = item;
          else current.places.push(item);
        }
      } else if (entity === 'itineraryDays') {
        if (action === 'delete') {
          current.itineraryDays = (current.itineraryDays || []).filter(x => x.id !== id);
        } else if (item && item.id) {
          const list = current.itineraryDays || [];
          const idx = list.findIndex(x => x.id === item.id);
          if (idx >= 0) list[idx] = item;
          else list.push(item);
          current.itineraryDays = list;
        }
      } else if (entity === 'itineraryItems') {
        if (action === 'delete') {
          current.itineraryItems = (current.itineraryItems || []).filter(x => x.id !== id);
        } else if (item && item.id) {
          const list = current.itineraryItems || [];
          const idx = list.findIndex(x => x.id === item.id);
          if (idx >= 0) list[idx] = item;
          else list.push(item);
          current.itineraryItems = list;
        }
      } else if (entity === 'trip' || entity === 'trips') {
        if (action === 'delete') {
          const delId = id || tripId;
          if (delId) {
            delete store.trips[delId];
            store.deletedTripIds = Array.from(new Set([...(store.deletedTripIds || []), delId]));
          }
          store.lastUpdated = now;
          saveSyncStore(store);
          return NextResponse.json(
            { success: true, serverTime: now, lastUpdated: now },
            { headers: CORS_HEADERS }
          );
        } else if (item) {
          store.deletedTripIds = (store.deletedTripIds || []).filter((x) => x !== tripId);
          current.trip = {
            ...(current.trip || {}),
            ...item,
            totalBudget: item.totalBudget !== undefined ? item.totalBudget : current.trip?.totalBudget,
            totalUpiAmount: item.totalUpiAmount !== undefined ? item.totalUpiAmount : current.trip?.totalUpiAmount,
            emergencyReserve: item.emergencyReserve !== undefined ? item.emergencyReserve : current.trip?.emergencyReserve,
            openingCash: item.openingCash !== undefined ? item.openingCash : current.trip?.openingCash,
            updatedAt: item.updatedAt || now,
          };
        }
      }
    }

    current.lastUpdated = now;
    store.lastUpdated = now;
    saveSyncStore(store);

    return NextResponse.json(
      {
        success: true,
        serverTime: now,
        lastUpdated: now,
      },
      { headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
