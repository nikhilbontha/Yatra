'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  MessageSquare,
  Mic,
  Phone,
  PhoneOff,
  Plus,
  Send,
  Settings,
  Trash2,
  Video,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { getCommunityProfile } from '@/lib/community/profile-service';
import {
  buildFreeStunRtcConfig,
  createInboxThread,
  getInboxPrivacyToggles,
  InboxMessage,
  InboxPrivacyToggles,
  InboxThread,
  listInboxThreads,
  listThreadMessages,
  reactToInboxMessage,
  saveInboxPrivacyToggles,
  sendInboxMessage,
  ThreadType,
  unsendInboxMessage,
} from '@/lib/community/inbox-calls-service';

export default function CommunityInboxPage() {
  const { darkMode } = useCommunityTheme();
  const [userId, setUserId] = useState<string>('guest');
  const [username, setUsername] = useState<string>('traveller');
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('');
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [draftMsg, setDraftMsg] = useState('');
  const [replyTo, setReplyTo] = useState<InboxMessage | null>(null);
  const [disappearing24h, setDisappearing24h] = useState(false);

  // New Thread
  const [showNewThread, setShowNewThread] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<ThreadType>('direct');
  const [newParticipants, setNewParticipants] = useState('');

  // Privacy toggles
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [toggles, setToggles] = useState<InboxPrivacyToggles>({
    showOnlineStatus: true,
    sendReadReceipts: true,
    showTypingIndicator: true,
  });

  // Free STUN-only Call state
  const [callMode, setCallMode] = useState<'idle' | 'audio' | 'video'>('idle');
  const [callStatus, setCallStatus] = useState<string>('');
  const [callError, setCallError] = useState<string | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const sb = getSupabaseClient();
      let uid = 'guest';
      if (sb) {
        const { data } = await sb.auth.getUser();
        if (data.user) {
          uid = data.user.id;
          const prof = await getCommunityProfile(uid);
          if (prof && active) setUsername(prof.username);
        }
      }
      if (!active) return;
      setUserId(uid);
      setToggles(getInboxPrivacyToggles(uid));
      const list = listInboxThreads(uid);
      setThreads(list);
      if (list.length > 0) {
        setActiveThreadId(list[0].id);
        setMessages(listThreadMessages(uid, list[0].id));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!activeThreadId) return;
    setMessages(listThreadMessages(userId, activeThreadId));
  }, [activeThreadId, userId]);

  const stopCall = () => {
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setCallMode('idle');
    setCallStatus('');
  };

  const startFreeStunCall = async (mode: 'audio' | 'video') => {
    setCallError(null);
    if (typeof RTCPeerConnection === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCallError('WebRTC calling is not supported on this browser/device.');
      return;
    }
    try {
      setCallMode(mode);
      setCallStatus('Connecting via Free STUN (no TURN relay)...');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video',
      });
      localStreamRef.current = stream;
      if (localVideoRef.current && mode === 'video') {
        localVideoRef.current.srcObject = stream;
      }
      const pc = new RTCPeerConnection(buildFreeStunRtcConfig());
      pcRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
          setCallError(
            'Could not connect peer-to-peer call. Your network/NAT firewall may require a TURN relay (unavailable on Free tier).'
          );
          stopCall();
        } else if (pc.iceConnectionState === 'connected') {
          setCallStatus('Connected (Peer-to-Peer STUN)');
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      setCallStatus('Ringing / Waiting for peer SDP answer (Free STUN)...');
    } catch {
      setCallError(
        'Unable to access microphone/camera or connect via Free STUN. Check permissions or network firewall.'
      );
      stopCall();
    }
  };

  const handleCreateThread = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const created = createInboxThread(userId, {
      title: newTitle,
      type: newType,
      participantUsernames: newParticipants
        .split(',')
        .map((s) => s.trim().replace(/^@/, ''))
        .filter(Boolean),
    });
    setThreads(listInboxThreads(userId));
    setActiveThreadId(created.id);
    setNewTitle('');
    setNewParticipants('');
    setShowNewThread(false);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThreadId || !draftMsg.trim()) return;
    await sendInboxMessage({
      userId,
      threadId: activeThreadId,
      senderUsername: username,
      body: draftMsg,
      replyToId: replyTo?.id,
      disappearingHours: disappearing24h ? 24 : 0,
    });
    setMessages(listThreadMessages(userId, activeThreadId));
    setThreads(listInboxThreads(userId));
    setDraftMsg('');
    setReplyTo(null);
  };

  const activeThread = threads.find((t) => t.id === activeThreadId);

  const cardClass = darkMode
    ? 'bg-[#0F241D] border-[#214539] text-[#F4EFE4]'
    : 'bg-white border-[#E5DEC9] text-[#11261E]';
  const inputClass = darkMode
    ? 'bg-[#091512] border-[#214539] text-[#F4EFE4]'
    : 'bg-[#FAF5EA] border-[#E5DEC9] text-[#11261E]';

  return (
    <div className="space-y-4">
      <div className={`rounded-2xl border p-4 flex items-center justify-between gap-2 flex-wrap ${cardClass}`}>
        <div>
          <h1 className="text-lg font-black flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#0F5B44]" />
            <span>Traveller Inbox &amp; Calls</span>
          </h1>
          <p className="text-xs opacity-75">
            1:1 &amp; trip group chats · Disappearing messages · Free STUN-only P2P calls
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPrivacy((s) => !s)}
            className={`px-3 py-1.5 rounded-full border text-xs font-bold flex items-center gap-1 ${inputClass}`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Chat Privacy</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNewThread((s) => !s)}
            className="px-3 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
        </div>
      </div>

      {showPrivacy && (
        <div className={`rounded-2xl border p-4 space-y-2 text-xs ${cardClass}`}>
          <p className="font-black">Inbox Privacy Toggles</p>
          {(
            [
              ['showOnlineStatus', 'Show Online Status'],
              ['sendReadReceipts', 'Send Read Receipts (Seen)'],
              ['showTypingIndicator', 'Show Typing Indicator'],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={toggles[k]}
                onChange={(e) => {
                  const next = { ...toggles, [k]: e.target.checked };
                  setToggles(next);
                  saveInboxPrivacyToggles(userId, next);
                }}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      )}

      {showNewThread && (
        <form onSubmit={handleCreateThread} className={`rounded-2xl border p-4 space-y-2.5 ${cardClass}`}>
          <p className="text-xs font-black">Start New Conversation</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Chat title or @username"
              className={`px-3 py-2 rounded-xl border text-xs ${inputClass}`}
            />
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as ThreadType)}
              className={`px-3 py-2 rounded-xl border text-xs ${inputClass}`}
            >
              <option value="direct">1:1 Direct Message</option>
              <option value="group">Group Chat</option>
              <option value="trip_chat">Trip Group Chat</option>
              <option value="request">Message Request</option>
            </select>
            <input
              type="text"
              value={newParticipants}
              onChange={(e) => setNewParticipants(e.target.value)}
              placeholder="Participants (@a, @b)"
              className={`px-3 py-2 rounded-xl border text-xs ${inputClass}`}
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
          >
            Create Thread
          </button>
        </form>
      )}

      {callError && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2 text-xs font-semibold flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{callError}</span>
        </div>
      )}

      {callMode !== 'idle' && (
        <div className={`rounded-2xl border p-4 space-y-2 ${cardClass}`}>
          <div className="flex items-center justify-between">
            <p className="text-xs font-black">
              {callMode === 'video' ? 'Video Call' : 'Voice Call'} · {callStatus}
            </p>
            <button
              type="button"
              onClick={stopCall}
              className="px-3 py-1 rounded-full bg-rose-600 text-white text-xs font-bold flex items-center gap-1"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>End Call</span>
            </button>
          </div>
          {callMode === 'video' && (
            <video ref={localVideoRef} autoPlay muted playsInline className="w-40 rounded-xl bg-black" />
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Thread List */}
        <div className={`rounded-2xl border p-3 space-y-2 ${cardClass}`}>
          <p className="text-xs font-black uppercase tracking-wider opacity-75">Conversations</p>
          {threads.length === 0 ? (
            <p className="text-xs opacity-70 py-4 text-center">
              No chats yet. Tap &ldquo;New Chat&rdquo; to message a traveller or trip group.
            </p>
          ) : (
            <div className="space-y-1.5">
              {threads.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveThreadId(t.id)}
                  className={`w-full text-left rounded-xl border p-2.5 transition ${
                    activeThreadId === t.id ? 'border-[#0F5B44] bg-[#0F5B44]/10' : inputClass
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-black">
                    <span className="truncate">{t.title}</span>
                    <span className="text-[10px] opacity-70 uppercase">{t.type.replace('_', ' ')}</span>
                  </div>
                  <p className="text-[11px] opacity-75 truncate mt-0.5">{t.lastMessagePreview}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Active Chat Pane */}
        <div className={`md:col-span-2 rounded-2xl border p-3 flex flex-col min-h-[340px] ${cardClass}`}>
          {!activeThread ? (
            <div className="flex-1 flex items-center justify-center text-xs opacity-70">
              Select or start a conversation to chat or place a Free STUN call.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between pb-2.5 border-b border-black/10 gap-2 flex-wrap">
                <div>
                  <p className="text-sm font-black">{activeThread.title}</p>
                  <p className="text-[10.5px] opacity-75">
                    {activeThread.participantUsernames.length > 0
                      ? activeThread.participantUsernames.map((u) => `@${u}`).join(', ')
                      : 'Private thread'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDisappearing24h((d) => !d)}
                    className={`px-2.5 py-1 rounded-full border text-[10.5px] font-bold flex items-center gap-1 ${
                      disappearing24h ? 'bg-amber-500 text-white border-amber-500' : inputClass
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    <span>{disappearing24h ? '24h Timer ON' : 'Disappearing Off'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void startFreeStunCall('audio')}
                    title="Voice Call (Free STUN)"
                    className={`p-2 rounded-full border ${inputClass}`}
                  >
                    <Phone className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void startFreeStunCall('video')}
                    title="Video Call (Free STUN)"
                    className={`p-2 rounded-full border ${inputClass}`}
                  >
                    <Video className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto py-3 space-y-2 max-h-72">
                {messages.length === 0 ? (
                  <p className="text-xs opacity-70 text-center py-6">No messages yet. Say namaste!</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`rounded-xl border p-2.5 text-xs space-y-1 ${inputClass}`}>
                      <div className="flex items-center justify-between text-[10.5px] opacity-75">
                        <span className="font-bold">@{m.senderUsername}</span>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => setReplyTo(m)} className="hover:underline">
                            Reply
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setMessages(reactToInboxMessage(userId, activeThread.id, m.id, '❤️'))
                            }
                          >
                            ❤️
                          </button>
                          {!m.isUnsent && m.senderId === userId && (
                            <button
                              type="button"
                              onClick={() =>
                                setMessages(unsendInboxMessage(userId, activeThread.id, m.id))
                              }
                              title="Unsend"
                            >
                              <Trash2 className="w-3 h-3 text-rose-500" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className={m.isUnsent ? 'italic opacity-60' : ''}>{m.body}</p>
                      {Object.entries(m.reactions).some(([, arr]) => arr.length > 0) && (
                        <div className="flex gap-1 pt-0.5">
                          {Object.entries(m.reactions).map(
                            ([em, arr]) =>
                              arr.length > 0 && (
                                <span
                                  key={em}
                                  className="px-1.5 py-0.5 rounded-full bg-black/10 text-[10px]"
                                >
                                  {em} {arr.length}
                                </span>
                              )
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {replyTo && (
                <div className="text-[11px] px-2.5 py-1 rounded-lg bg-[#0F5B44]/10 flex items-center justify-between mb-1.5">
                  <span className="truncate">Replying to @{replyTo.senderUsername}: {replyTo.body}</span>
                  <button type="button" onClick={() => setReplyTo(null)} className="font-bold ml-2">
                    ×
                  </button>
                </div>
              )}

              <form onSubmit={handleSend} className="flex items-center gap-2 pt-2 border-t border-black/10">
                <button
                  type="button"
                  onClick={() =>
                    void sendInboxMessage({
                      userId,
                      threadId: activeThread.id,
                      senderUsername: username,
                      body: '🎙️ Voice note (recorded locally)',
                      mediaType: 'voice',
                    }).then(() => setMessages(listThreadMessages(userId, activeThread.id)))
                  }
                  title="Send Voice Note"
                  className={`p-2 rounded-xl border ${inputClass}`}
                >
                  <Mic className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  value={draftMsg}
                  onChange={(e) => setDraftMsg(e.target.value)}
                  placeholder="Write a message..."
                  className={`flex-1 px-3 py-2 rounded-xl border text-xs ${inputClass}`}
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
