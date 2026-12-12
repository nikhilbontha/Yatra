import {
  db,
  recordDeletedStay,
  recordDeletedTransport,
  getUserDeletedStayIds,
  getUserDeletedTransportIds,
  getFullTripData,
} from './db';
import { isCapacitorNative } from './capacitor-native';
import { safeParseJson } from './safe-json';
import { DEFAULT_USER_ID, getActiveUserId, scopeStorageKey } from './user-isolation';

export const DEFAULT_PC_SYNC_ORIGIN = 'http://192.168.31.76:3000';
export const FALLBACK_PC_SYNC_ORIGINS = ['http://10.218.136.167:3000', 'http://10.64.80.167:3000', 'http://10.0.2.2:3000'];
export const EMULATOR_PC_SYNC_ORIGIN = 'http://10.0.2.2:3000';

let resolvedNativeSyncOrigin: string | null = null;

export function getLocalSyncBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const saved = localStorage.getItem('yatra_local_sync_server_url');
    if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  } catch { }
  if (isCapacitorNative()) return resolvedNativeSyncOrigin || DEFAULT_PC_SYNC_ORIGIN;
  return '';
}

export function resolveLocalMediaUrl(url?: string): string {
  if (!url) return '';
  if (url.startsWith('/api/media')) {
    const base = getLocalSyncBaseUrl();
    return base ? `${base}${url}` : url;
  }
  return url;
}

export interface UserProfileSync {
  userName?: string;
  userBio?: string;
  userEmail?: string;
  userAvatar?: string;
  offlineAccess?: boolean;
  updatedAt?: string;
}

export interface LocalSyncPullResult {
  updated: boolean;
  hasServerData?: boolean;
  serverTime?: string;
  lastUpdated?: string;
}

function readLocalProfileFromStorage(): UserProfileSync | null {
  if (typeof window === 'undefined') return null;
  try {
    const userName = localStorage.getItem('yatra_user_name') || undefined;
    const userBio = localStorage.getItem('yatra_user_bio') || undefined;
    const userEmail = localStorage.getItem('yatra_user_email') || undefined;
    const userAvatar = localStorage.getItem('yatra_user_avatar') || undefined;
    const offlineRaw = localStorage.getItem('yatra_offline_access');
    const offlineAccess = offlineRaw !== null ? offlineRaw === 'true' : undefined;
    const updatedAt = localStorage.getItem('yatra_profile_updated_at') || undefined;
    if (!userName && !userBio && !userEmail && !userAvatar && offlineAccess === undefined) {
      return null;
    }
    return { userName, userBio, userEmail, userAvatar, offlineAccess, updatedAt };
  } catch {
    return null;
  }
}

/**
 * Push user profile settings (avatar, name, bio, email, offlineAccess) to the local server
 */
export async function pushLocalProfileToServer(partial?: Partial<UserProfileSync>): Promise<void> {
  if (typeof window === 'undefined') return;
  if (getActiveUserId() !== DEFAULT_USER_ID) return;
  try {
    const now = new Date().toISOString();
    const stored = readLocalProfileFromStorage() || {};
    const profile: UserProfileSync = {
      ...stored,
      ...(partial || {}),
      updatedAt: partial?.updatedAt || now,
    };
    try {
      localStorage.setItem('yatra_profile_updated_at', profile.updatedAt!);
    } catch { }
    await fetch(`${getLocalSyncBaseUrl()}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile }),
    });
  } catch (err) {
    console.debug('[LocalSync] Could not push profile to local server:', err);
  }
}

function stripHeavyNoteMediaForSync(note: any): any {
  if (!note || typeof note !== 'object') return note;
  const clean = { ...note };
  if (clean.originalMediaUrl || (typeof clean.mediaDataUrl === 'string' && (clean.mediaDataUrl.startsWith('data:video/') || clean.mediaDataUrl.length > 150000))) {
    clean.mediaDataUrl = undefined;
  }
  if (typeof clean.thumbnailUrl === 'string' && (clean.thumbnailUrl.startsWith('data:video/') || clean.thumbnailUrl.length > 100000)) {
    clean.thumbnailUrl = undefined;
  }
  if (Array.isArray(clean.photos)) {
    clean.photos = clean.photos.filter((p: any) => typeof p === 'string' && !p.startsWith('data:video/') && p.length <= 150000);
  }
  return clean;
}

/**
 * Push an individual mutation to the local server immediately
 */
export async function pushLocalChangeToServer(
  tripId: string,
  entity: 'accommodations' | 'transportLegs' | 'expenses' | 'documents' | 'notes' | 'checklists' | 'places' | 'itineraryDays' | 'itineraryItems' | 'trip',
  action: 'create' | 'update' | 'delete',
  itemOrId: any
): Promise<void> {
  if (typeof window === 'undefined') return;
  if (getActiveUserId() !== DEFAULT_USER_ID) return;
  try {
    const safeItem =
      action !== 'delete' && entity === 'notes'
        ? stripHeavyNoteMediaForSync(itemOrId)
        : itemOrId;
    const payload = {
      tripId,
      delta: {
        entity,
        action,
        item: action !== 'delete' ? safeItem : undefined,
        id: action === 'delete' ? (typeof itemOrId === 'string' ? itemOrId : itemOrId?.id) : undefined,
      },
    };

    await fetch(`${getLocalSyncBaseUrl()}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    // Non-blocking, fails quietly if offline
    console.debug('[LocalSync] Could not push change to local server:', err);
  }
}

/**
 * Bulk upload full local trip state to the local server
 */
export async function pushFullLocalStateToServer(tripId: string): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (getActiveUserId() !== DEFAULT_USER_ID) return null;
  try {
    const full = await getFullTripData(tripId);
    const itineraryItems = await db.itineraryItems.where('tripId').equals(tripId).toArray();
    const deletedStays = await getUserDeletedStayIds();
    const deletedTransports = await getUserDeletedTransportIds();
    const localProfile = readLocalProfileFromStorage();

    const payload = {
      tripId,
      profile: localProfile || undefined,
      fullData: {
        trip: full.trip,
        itineraryDays: full.days,
        itineraryItems,
        expenses: full.expenses,
        accommodations: full.accommodations,
        transportLegs: full.transportLegs,
        documents: full.documents,
        places: full.places,
        checklists: full.checklists,
        notes: (full.notes || []).map(stripHeavyNoteMediaForSync),
        deletedStayIds: Array.from(deletedStays),
        deletedTransportIds: Array.from(deletedTransports),
      },
    };

    const res = await fetch(`${getLocalSyncBaseUrl()}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const json = await safeParseJson<any>(res);
      if (json) {
        return json.serverTime || json.lastUpdated || new Date().toISOString();
      }
    }
  } catch (err) {
    console.debug('[LocalSync] Could not push full state to local server:', err);
  }
  return null;
}

/**
 * Pull updates from the local server and apply them to local Dexie IndexedDB
 */
export async function pullLocalServerUpdates(
  tripId: string,
  sinceTimestamp?: string | null
): Promise<LocalSyncPullResult> {
  if (typeof window === 'undefined') return { updated: false };
  if (getActiveUserId() !== DEFAULT_USER_ID) return { updated: false };
  try {
    const queryPath = `/api/sync?tripId=${encodeURIComponent(tripId)}${sinceTimestamp ? `&since=${encodeURIComponent(sinceTimestamp)}` : ''}`;
    const baseUrl = getLocalSyncBaseUrl();
    let res: Response | null = null;

    const tryFetch = async (targetBase: string): Promise<Response | null> => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 2500) : null;
      try {
        return await fetch(`${targetBase}${queryPath}`, {
          method: 'GET',
          signal: controller?.signal,
        });
      } catch {
        return null;
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    };

    res = await tryFetch(baseUrl);
    if ((!res || !res.ok) && isCapacitorNative()) {
      for (const candidate of FALLBACK_PC_SYNC_ORIGINS) {
        if (candidate === baseUrl) continue;
        const altRes = await tryFetch(candidate);
        if (altRes && altRes.ok) {
          resolvedNativeSyncOrigin = candidate;
          res = altRes;
          break;
        }
      }
    }
    if (!res || !res.ok) return { updated: false };

    const json = await safeParseJson<any>(res);
    if (!json || !json.updated || (!json.data && !json.profile && !Array.isArray(json.allTrips))) {
      return {
        updated: false,
        hasServerData: Boolean(json.hasServerData),
        serverTime: json.serverTime,
        lastUpdated: json.lastUpdated,
      };
    }

    // 0. Merge Profile Info (avatar, name, bio, email, offlineAccess)
    if (json.profile && typeof json.profile === 'object') {
      try {
        const p = json.profile as UserProfileSync;
        const localProfileTs = localStorage.getItem('yatra_profile_updated_at');
        const serverTs = p.updatedAt ? new Date(p.updatedAt).getTime() : 0;
        const localTs = localProfileTs ? new Date(localProfileTs).getTime() : 0;
        if (!localProfileTs || serverTs > localTs) {
          if (p.userName) localStorage.setItem('yatra_user_name', p.userName);
          if (p.userBio) localStorage.setItem('yatra_user_bio', p.userBio);
          if (p.userEmail) localStorage.setItem('yatra_user_email', p.userEmail);
          if (p.userAvatar) localStorage.setItem('yatra_user_avatar', p.userAvatar);
          if (p.offlineAccess !== undefined) {
            localStorage.setItem('yatra_offline_access', String(p.offlineAccess));
          }
          if (p.updatedAt) {
            localStorage.setItem('yatra_profile_updated_at', p.updatedAt);
          }
          window.dispatchEvent(new Event('yatra_avatar_updated'));
          window.dispatchEvent(new Event('yatra_profile_updated'));
        }
      } catch { }
    } else {
      const localProfile = readLocalProfileFromStorage();
      if (localProfile) {
        pushLocalProfileToServer(localProfile).catch(() => { });
      }
    }

    // 0b. Apply deletedTripIds tombstones & merge allTrips summaries/records
    const deletedTripIdSet = new Set<string>(Array.isArray(json.deletedTripIds) ? json.deletedTripIds : []);
    const scopedDeletedKey = scopeStorageKey('yatra_deleted_trip_ids');
    if (typeof window !== 'undefined') {
      try {
        const localDel = localStorage.getItem(scopedDeletedKey);
        if (localDel) {
          for (const id of JSON.parse(localDel)) deletedTripIdSet.add(id);
        }
      } catch { }
    }
    for (const delTripId of deletedTripIdSet) {
      await db.trips.delete(delTripId);
    }
    if (typeof window !== 'undefined' && deletedTripIdSet.size > 0) {
      try {
        localStorage.setItem(scopedDeletedKey, JSON.stringify(Array.from(deletedTripIdSet)));
      } catch {}
    }

    if (Array.isArray(json.allTrips)) {
      for (const serverTrip of json.allTrips) {
        if (!serverTrip || !serverTrip.id || deletedTripIdSet.has(serverTrip.id)) continue;
        const existingTrip = await db.trips.get(serverTrip.id);
        const serverUpdated = serverTrip.updatedAt ? new Date(serverTrip.updatedAt).getTime() : 0;
        const localUpdated = existingTrip?.updatedAt ? new Date(existingTrip.updatedAt).getTime() : 0;
        if (!existingTrip || serverUpdated > localUpdated) {
          await db.trips.put({
            ...(existingTrip || {}),
            ...serverTrip,
            isActive: existingTrip ? existingTrip.isActive : false,
          });
        }
      }
    }

    const data = json.data || {};

    // 1. Merge Trip Settings & Budget Ceilings
    if (data.trip && typeof data.trip === 'object') {
      const existingTrip = await db.trips.get(data.trip.id || tripId);
      const serverUpdated = data.trip.updatedAt ? new Date(data.trip.updatedAt).getTime() : 0;
      const localUpdated = existingTrip?.updatedAt ? new Date(existingTrip.updatedAt).getTime() : 0;

      // Only merge server trip if server has strictly newer timestamp, or local has no trip yet
      if (!existingTrip || serverUpdated > localUpdated) {
        const totalBudget = (data.trip.totalBudget !== undefined && Number(data.trip.totalBudget) > 0)
          ? Number(data.trip.totalBudget)
          : (existingTrip?.totalBudget || 0);

        const mergedTrip = {
          ...(existingTrip || {}),
          ...data.trip,
          totalBudget,
          totalUpiAmount: data.trip.totalUpiAmount !== undefined ? data.trip.totalUpiAmount : existingTrip?.totalUpiAmount,
          emergencyReserve: data.trip.emergencyReserve !== undefined ? data.trip.emergencyReserve : existingTrip?.emergencyReserve,
          openingCash: data.trip.openingCash !== undefined ? data.trip.openingCash : existingTrip?.openingCash,
        };
        await db.trips.put(mergedTrip);
        try {
          localStorage.setItem(scopeStorageKey('yatra_persisted_trip'), JSON.stringify(mergedTrip));
        } catch { }
      }
    }

    // 2. Apply tombstone deletions
    if (Array.isArray(data.deletedStayIds)) {
      for (const stayId of data.deletedStayIds) {
        await recordDeletedStay(stayId);
        await db.accommodations.delete(stayId);
      }
    }

    if (Array.isArray(data.deletedTransportIds)) {
      for (const legId of data.deletedTransportIds) {
        await recordDeletedTransport(legId);
        await db.transportLegs.delete(legId);
      }
    }

    if (Array.isArray(data.deletedExpenseIds)) {
      for (const expId of data.deletedExpenseIds) {
        await db.expenses.delete(expId);
      }
    }

    if (Array.isArray(data.deletedNoteIds)) {
      for (const noteId of data.deletedNoteIds) {
        await db.notes.delete(noteId);
      }
    }

    // 3. Merge entity collections
    if (Array.isArray(data.accommodations)) {
      const deletedStays = await getUserDeletedStayIds();
      for (const stay of data.accommodations) {
        if (!deletedStays.has(stay.id)) {
          await db.accommodations.put(stay);
        }
      }
    }

    if (Array.isArray(data.transportLegs)) {
      const deletedTransports = await getUserDeletedTransportIds();
      for (const leg of data.transportLegs) {
        if (!deletedTransports.has(leg.id)) {
          await db.transportLegs.put(leg);
        }
      }
    }

    if (Array.isArray(data.expenses)) {
      for (const exp of data.expenses) {
        await db.expenses.put(exp);
      }
    }

    if (Array.isArray(data.documents)) {
      for (const doc of data.documents) {
        await db.documents.put(doc);
      }
    }

    if (Array.isArray(data.notes)) {
      const deletedNoteSet = new Set<string>(Array.isArray(data.deletedNoteIds) ? data.deletedNoteIds : []);
      for (const note of data.notes) {
        if (!note?.id || deletedNoteSet.has(note.id)) continue;
        const existingNote = await db.notes.get(note.id);
        const mergedNote = existingNote
          ? {
            ...existingNote,
            ...note,
            mediaDataUrl: note.mediaDataUrl || existingNote.mediaDataUrl,
            thumbnailUrl: note.thumbnailUrl || existingNote.thumbnailUrl,
            photos: (note.photos && note.photos.length > 0) ? note.photos : existingNote.photos,
          }
          : note;
        await db.notes.put(mergedNote);
      }
    }

    if (Array.isArray(data.checklists)) {
      for (const item of data.checklists) {
        await db.checklists.put(item);
      }
    }

    if (Array.isArray(data.places)) {
      for (const place of data.places) {
        await db.places.put(place);
      }
    }

    if (Array.isArray(data.itineraryDays)) {
      for (const day of data.itineraryDays) {
        await db.itineraryDays.put(day);
      }
    }

    if (Array.isArray(data.itineraryItems)) {
      for (const item of data.itineraryItems) {
        await db.itineraryItems.put(item);
      }
    }

    return {
      updated: true,
      hasServerData: true,
      serverTime: json.serverTime,
      lastUpdated: json.lastUpdated,
    };
  } catch (err) {
    console.debug('[LocalSync] Could not pull from local server:', err);
    return { updated: false };
  }
}

/**
 * 2-way Instant Local Server Sync (pushes latest local state, then pulls latest updates)
 */
export async function triggerTwoWayLocalSync(tripId: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    await pullLocalServerUpdates(tripId, null);
    await pushFullLocalStateToServer(tripId);
    await pullLocalServerUpdates(tripId, null);
    return true;
  } catch (err) {
    console.warn('[LocalSync] Two-way sync error:', err);
    return false;
  }
}
