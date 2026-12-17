import { getSupabaseClient } from '@/lib/supabase';
import { scopeStorageKey } from '@/lib/user-isolation';

export type ThreadType = 'direct' | 'group' | 'trip_chat' | 'request';

export interface InboxMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderUsername: string;
  body: string;
  mediaType?: 'image' | 'video' | 'voice' | 'post_share';
  mediaUrl?: string;
  replyToId?: string;
  reactions: Record<string, string[]>; // emoji -> userIds
  isUnsent?: boolean;
  expiresAt?: string; // disappearing messages
  createdAt: string;
}

export interface InboxThread {
  id: string;
  type: ThreadType;
  title: string;
  participantUsernames: string[];
  isRequestPending?: boolean;
  disappearingHours?: number; // 0 = off, 24 = 24h
  lastMessagePreview: string;
  updatedAt: string;
}

export const FREE_STUN_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const THREADS_KEY = 'nikdhara_community_inbox_threads_v1';
const MESSAGES_KEY = 'nikdhara_community_inbox_messages_v1';
const PRIVACY_TOGGLES_KEY = 'nikdhara_community_inbox_toggles_v1';

export interface InboxPrivacyToggles {
  showOnlineStatus: boolean;
  sendReadReceipts: boolean;
  showTypingIndicator: boolean;
}

export function getInboxPrivacyToggles(userId: string): InboxPrivacyToggles {
  if (typeof window === 'undefined') {
    return { showOnlineStatus: true, sendReadReceipts: true, showTypingIndicator: true };
  }
  try {
    const raw = window.localStorage.getItem(scopeStorageKey(PRIVACY_TOGGLES_KEY, userId));
    return raw
      ? (JSON.parse(raw) as InboxPrivacyToggles)
      : { showOnlineStatus: true, sendReadReceipts: true, showTypingIndicator: true };
  } catch {
    return { showOnlineStatus: true, sendReadReceipts: true, showTypingIndicator: true };
  }
}

export function saveInboxPrivacyToggles(userId: string, toggles: InboxPrivacyToggles): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(scopeStorageKey(PRIVACY_TOGGLES_KEY, userId), JSON.stringify(toggles));
  } catch {
    // Ignore
  }
}

export function listInboxThreads(userId: string): InboxThread[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(scopeStorageKey(THREADS_KEY, userId));
    return raw ? (JSON.parse(raw) as InboxThread[]) : [];
  } catch {
    return [];
  }
}

function saveInboxThreads(userId: string, list: InboxThread[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(scopeStorageKey(THREADS_KEY, userId), JSON.stringify(list.slice(0, 80)));
  } catch {
    // Ignore
  }
}

export function createInboxThread(
  userId: string,
  params: {
    title: string;
    type: ThreadType;
    participantUsernames: string[];
  }
): InboxThread {
  const thread: InboxThread = {
    id: `thr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: params.type,
    title: params.title.trim() || 'Travel Chat',
    participantUsernames: params.participantUsernames,
    isRequestPending: params.type === 'request',
    disappearingHours: 0,
    lastMessagePreview: 'Conversation started',
    updatedAt: new Date().toISOString(),
  };
  const next = [thread, ...listInboxThreads(userId)];
  saveInboxThreads(userId, next);
  return thread;
}

export function listThreadMessages(userId: string, threadId: string): InboxMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(scopeStorageKey(`${MESSAGES_KEY}_${threadId}`, userId));
    const list = raw ? (JSON.parse(raw) as InboxMessage[]) : [];
    const now = Date.now();
    return list.filter((m) => !m.expiresAt || Date.parse(m.expiresAt) > now);
  } catch {
    return [];
  }
}

function saveThreadMessages(userId: string, threadId: string, msgs: InboxMessage[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      scopeStorageKey(`${MESSAGES_KEY}_${threadId}`, userId),
      JSON.stringify(msgs.slice(-200))
    );
  } catch {
    // Ignore
  }
}

export async function sendInboxMessage(params: {
  userId: string;
  threadId: string;
  senderUsername: string;
  body: string;
  mediaType?: 'image' | 'video' | 'voice' | 'post_share';
  mediaUrl?: string;
  replyToId?: string;
  disappearingHours?: number;
}): Promise<InboxMessage> {
  const now = Date.now();
  const expiresAt =
    params.disappearingHours && params.disappearingHours > 0
      ? new Date(now + params.disappearingHours * 3600 * 1000).toISOString()
      : undefined;

  const msg: InboxMessage = {
    id: `msg-${now}-${Math.random().toString(36).slice(2, 6)}`,
    threadId: params.threadId,
    senderId: params.userId,
    senderUsername: params.senderUsername,
    body: params.body.trim(),
    mediaType: params.mediaType,
    mediaUrl: params.mediaUrl,
    replyToId: params.replyToId,
    reactions: {},
    expiresAt,
    createdAt: new Date(now).toISOString(),
  };

  const msgs = [...listThreadMessages(params.userId, params.threadId), msg];
  saveThreadMessages(params.userId, params.threadId, msgs);

  const threads = listInboxThreads(params.userId).map((t) =>
    t.id === params.threadId
      ? {
          ...t,
          lastMessagePreview: msg.body || `[${msg.mediaType || 'media'}]`,
          updatedAt: msg.createdAt,
        }
      : t
  );
  saveInboxThreads(params.userId, threads);

  // Broadcast over Supabase Realtime channel if available (no paid relay)
  const sb = getSupabaseClient();
  if (sb) {
    try {
      const ch = sb.channel(`community-dm-${params.threadId}`);
      await ch.send({ type: 'broadcast', event: 'dm_message', payload: msg });
    } catch {
      // Offline / local fallback already saved
    }
  }

  return msg;
}

export function unsendInboxMessage(userId: string, threadId: string, messageId: string): InboxMessage[] {
  const msgs = listThreadMessages(userId, threadId).map((m) =>
    m.id === messageId ? { ...m, body: 'Message unsent', isUnsent: true, mediaUrl: undefined } : m
  );
  saveThreadMessages(userId, threadId, msgs);
  return msgs;
}

export function reactToInboxMessage(
  userId: string,
  threadId: string,
  messageId: string,
  emoji: string
): InboxMessage[] {
  const msgs = listThreadMessages(userId, threadId).map((m) => {
    if (m.id !== messageId) return m;
    const prev = m.reactions[emoji] || [];
    const nextUsers = prev.includes(userId)
      ? prev.filter((id) => id !== userId)
      : [...prev, userId];
    return { ...m, reactions: { ...m.reactions, [emoji]: nextUsers } };
  });
  saveThreadMessages(userId, threadId, msgs);
  return msgs;
}

export function buildFreeStunRtcConfig(): RTCConfiguration {
  return {
    iceServers: FREE_STUN_ICE_SERVERS,
    iceTransportPolicy: 'all',
  };
}
