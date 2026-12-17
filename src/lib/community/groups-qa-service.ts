import { scopeStorageKey } from '@/lib/user-isolation';

export interface TravelGroupRecord {
  id: string;
  name: string;
  description: string;
  rules: string;
  regionTag: string;
  isPrivate: boolean;
  adminUserId: string;
  adminUsername: string;
  memberIds: string[];
  pendingRequestIds: string[];
  createdAt: string;
}

export type RsvpStatus = 'going' | 'interested' | 'none';

export interface GroupMeetupRecord {
  id: string;
  groupId: string;
  groupName: string;
  title: string;
  location: string;
  dateTimeIso: string;
  organizerUserId: string;
  organizerUsername: string;
  rsvpsByUser: Record<string, RsvpStatus>;
  createdAt: string;
}

export interface TravelBuddyListing {
  id: string;
  userId: string;
  username: string;
  destination: string;
  dateRange: string;
  travelStyle: string;
  note: string;
  interestedUserIds: string[];
  createdAt: string;
}

const GROUPS_KEY = 'nikdhara_community_groups_v1';
const MEETUPS_KEY = 'nikdhara_community_meetups_v1';
const BUDDY_BOARD_KEY = 'nikdhara_community_buddy_board_v1';
const BUDDY_OPTIN_KEY = 'nikdhara_community_buddy_optin_v1';

export function isAdultDob(dobIso: string, nowMs = Date.now()): boolean {
  if (!dobIso) return false;
  const birth = Date.parse(dobIso);
  if (Number.isNaN(birth)) return false;
  const ageYears = (nowMs - birth) / (365.25 * 24 * 3600 * 1000);
  return ageYears >= 18;
}

export function getTravelBuddyOptIn(userId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(scopeStorageKey(BUDDY_OPTIN_KEY, userId)) === '1';
  } catch {
    return false;
  }
}

export function setTravelBuddyOptIn(userId: string, enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(scopeStorageKey(BUDDY_OPTIN_KEY, userId), enabled ? '1' : '0');
  } catch {
    // Ignore
  }
}

export function listTravelGroups(): TravelGroupRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GROUPS_KEY);
    return raw ? (JSON.parse(raw) as TravelGroupRecord[]) : [];
  } catch {
    return [];
  }
}

function saveTravelGroups(list: TravelGroupRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GROUPS_KEY, JSON.stringify(list.slice(0, 100)));
  } catch {
    // Ignore
  }
}

export function createTravelGroup(params: {
  name: string;
  description: string;
  rules: string;
  regionTag: string;
  isPrivate: boolean;
  adminUserId: string;
  adminUsername: string;
}): TravelGroupRecord {
  const cleanName = params.name.trim();
  if (!cleanName) throw new Error('Group name is required.');
  const grp: TravelGroupRecord = {
    id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    description: params.description.trim(),
    rules: params.rules.trim() || 'Be respectful, share real travel facts, no spam.',
    regionTag: params.regionTag.trim() || 'All Bharat',
    isPrivate: params.isPrivate,
    adminUserId: params.adminUserId,
    adminUsername: params.adminUsername,
    memberIds: [params.adminUserId],
    pendingRequestIds: [],
    createdAt: new Date().toISOString(),
  };
  const next = [grp, ...listTravelGroups()];
  saveTravelGroups(next);
  return grp;
}

export function toggleJoinTravelGroup(groupId: string, userId: string): TravelGroupRecord[] {
  const list = listTravelGroups();
  const next = list.map((g) => {
    if (g.id !== groupId) return g;
    if (g.memberIds.includes(userId)) {
      if (g.adminUserId === userId) return g; // Admin stays in group
      return { ...g, memberIds: g.memberIds.filter((id) => id !== userId) };
    }
    if (g.isPrivate) {
      const pending = g.pendingRequestIds.includes(userId)
        ? g.pendingRequestIds.filter((id) => id !== userId)
        : [...g.pendingRequestIds, userId];
      return { ...g, pendingRequestIds: pending };
    }
    return { ...g, memberIds: [...g.memberIds, userId] };
  });
  saveTravelGroups(next);
  return next;
}

export function approveGroupRequest(
  groupId: string,
  adminUserId: string,
  requesterId: string
): TravelGroupRecord[] {
  const list = listTravelGroups();
  const next = list.map((g) => {
    if (g.id !== groupId || g.adminUserId !== adminUserId) return g;
    return {
      ...g,
      pendingRequestIds: g.pendingRequestIds.filter((id) => id !== requesterId),
      memberIds: g.memberIds.includes(requesterId) ? g.memberIds : [...g.memberIds, requesterId],
    };
  });
  saveTravelGroups(next);
  return next;
}

export function listGroupMeetups(): GroupMeetupRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MEETUPS_KEY);
    return raw ? (JSON.parse(raw) as GroupMeetupRecord[]) : [];
  } catch {
    return [];
  }
}

export function createGroupMeetup(params: {
  groupId: string;
  groupName: string;
  title: string;
  location: string;
  dateTimeIso: string;
  organizerUserId: string;
  organizerUsername: string;
}): GroupMeetupRecord {
  const meetup: GroupMeetupRecord = {
    id: `mtp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    groupId: params.groupId,
    groupName: params.groupName,
    title: params.title.trim(),
    location: params.location.trim(),
    dateTimeIso: params.dateTimeIso,
    organizerUserId: params.organizerUserId,
    organizerUsername: params.organizerUsername,
    rsvpsByUser: { [params.organizerUserId]: 'going' },
    createdAt: new Date().toISOString(),
  };
  const next = [meetup, ...listGroupMeetups()].slice(0, 100);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MEETUPS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return meetup;
}

export function setMeetupRsvp(
  meetupId: string,
  userId: string,
  status: RsvpStatus
): GroupMeetupRecord[] {
  const list = listGroupMeetups();
  const next = list.map((m) =>
    m.id === meetupId
      ? { ...m, rsvpsByUser: { ...m.rsvpsByUser, [userId]: status } }
      : m
  );
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MEETUPS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function listTravelBuddyListings(): TravelBuddyListing[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BUDDY_BOARD_KEY);
    return raw ? (JSON.parse(raw) as TravelBuddyListing[]) : [];
  } catch {
    return [];
  }
}

export function postTravelBuddyListing(params: {
  userId: string;
  username: string;
  destination: string;
  dateRange: string;
  travelStyle: string;
  note: string;
}): TravelBuddyListing {
  const item: TravelBuddyListing = {
    id: `bd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId: params.userId,
    username: params.username,
    destination: params.destination.trim(),
    dateRange: params.dateRange.trim(),
    travelStyle: params.travelStyle.trim() || 'Backpacking',
    note: params.note.trim(),
    interestedUserIds: [],
    createdAt: new Date().toISOString(),
  };
  const next = [item, ...listTravelBuddyListings()].slice(0, 100);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BUDDY_BOARD_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return item;
}

export function toggleBuddyInterest(listingId: string, userId: string): TravelBuddyListing[] {
  const list = listTravelBuddyListings();
  const next = list.map((b) => {
    if (b.id !== listingId) return b;
    const has = b.interestedUserIds.includes(userId);
    return {
      ...b,
      interestedUserIds: has
        ? b.interestedUserIds.filter((id) => id !== userId)
        : [...b.interestedUserIds, userId],
    };
  });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BUDDY_BOARD_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}
