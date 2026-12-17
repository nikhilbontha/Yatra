'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BookmarkPlus, Eye, Heart, MapPin, Pause, Play, Send, X } from 'lucide-react';
import {
  addStoryToHighlight,
  answerStoryQuiz,
  CommunityStoryItem,
  markStoryViewed,
  reactToStory,
  replyToStory,
  StoryAuthorGroup,
  voteOnStoryPoll,
} from '@/lib/community/stories-reels-service';

interface Props {
  group: StoryAuthorGroup;
  viewerId: string;
  viewerUsername: string;
  onClose: () => void;
  onUpdated: () => void;
}

export function StoryViewerModal({
  group,
  viewerId,
  viewerUsername,
  onClose,
  onUpdated,
}: Props) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [showViewers, setShowViewers] = useState(false);
  const [highlightMsg, setHighlightMsg] = useState<string | null>(null);
  const [localGroup, setLocalGroup] = useState<StoryAuthorGroup>(group);

  const story: CommunityStoryItem | undefined = localGroup.stories[index];
  const isOwner = story?.userId === viewerId;

  useEffect(() => {
    setLocalGroup(group);
  }, [group]);

  useEffect(() => {
    if (!story) return;
    markStoryViewed(story.id, viewerId);
    setProgress(0);
  }, [story?.id, viewerId]);

  useEffect(() => {
    if (!story || paused || showViewers) return;
    const stepMs = 100;
    const durationMs = story.mediaType === 'video' ? 12000 : 5000;
    const timer = setInterval(() => {
      setProgress((prev) => {
        const next = prev + (stepMs / durationMs) * 100;
        if (next >= 100) {
          if (index < localGroup.stories.length - 1) {
            setIndex((i) => i + 1);
            return 0;
          }
          onClose();
          return 100;
        }
        return next;
      });
    }, stepMs);
    return () => clearInterval(timer);
  }, [story, paused, showViewers, index, localGroup.stories.length, onClose]);

  const countdownLabel = useMemo(() => {
    if (!story?.countdown) return '';
    const diff = Date.parse(story.countdown.targetIso) - Date.now();
    if (Number.isNaN(diff) || diff <= 0) return 'Happening now!';
    const hrs = Math.floor(diff / 3600000);
    const days = Math.floor(hrs / 24);
    return days > 0 ? `${days}d ${hrs % 24}h left` : `${hrs}h left`;
  }, [story]);

  if (!story) return null;

  const patchStory = (updated: CommunityStoryItem | null) => {
    if (!updated) return;
    setLocalGroup((prev) => ({
      ...prev,
      stories: prev.stories.map((s) => (s.id === updated.id ? updated : s)),
    }));
    onUpdated();
  };

  const handleVote = (optIdx: number) => {
    patchStory(voteOnStoryPoll(story.id, viewerId, optIdx));
  };

  const handleQuiz = (optIdx: number) => {
    patchStory(answerStoryQuiz(story.id, viewerId, optIdx));
  };

  const handleReact = (emoji: string) => {
    patchStory(reactToStory(story.id, viewerId, emoji));
  };

  const handleReply = () => {
    if (!replyText.trim()) return;
    patchStory(replyToStory(story.id, viewerId, viewerUsername, replyText));
    setReplyText('');
  };

  const handleAddHighlight = () => {
    const title = story.locationTag || 'Travel Highlight';
    addStoryToHighlight(viewerId, title, story);
    setHighlightMsg(`Saved to "${title}" highlight`);
    setTimeout(() => setHighlightMsg(null), 2000);
  };

  const pollVotes = story.poll ? Object.values(story.poll.votesByUser) : [];
  const totalPollVotes = pollVotes.length;
  const myPollVote = story.poll?.votesByUser[viewerId];
  const myQuizAnswer = story.quiz?.answersByUser[viewerId];

  return (
    <div className="fixed inset-0 z-50 bg-black flex items-center justify-center">
      <div className="relative w-full max-w-md h-full sm:h-[90vh] sm:rounded-3xl overflow-hidden bg-[#091512] text-white flex flex-col">
        {/* Progress Bars */}
        <div className="absolute top-2 left-3 right-3 z-20 flex gap-1">
          {localGroup.stories.map((s, idx) => (
            <div key={s.id} className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden">
              <div
                className="h-full bg-white transition-all duration-100"
                style={{
                  width: idx < index ? '100%' : idx === index ? `${progress}%` : '0%',
                }}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute top-5 left-3 right-3 z-20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-[#0F5B44] flex items-center justify-center text-xs font-black overflow-hidden">
              {localGroup.authorAvatarUrl ? (
                <img
                  src={localGroup.authorAvatarUrl}
                  alt={localGroup.authorUsername}
                  className="w-full h-full object-cover"
                />
              ) : (
                localGroup.authorName.slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <p className="text-xs font-black flex items-center gap-1.5">
                <span>@{localGroup.authorUsername}</span>
                {story.audience === 'close_friends' && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-[9px] font-bold">
                    Close Friends
                  </span>
                )}
              </p>
              {story.locationTag && (
                <p className="text-[10px] opacity-80 flex items-center gap-0.5">
                  <MapPin className="w-2.5 h-2.5" />
                  <span>{story.locationTag}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1">
            {isOwner && (
              <button
                type="button"
                onClick={handleAddHighlight}
                title="Add to Highlight"
                className="p-1.5 rounded-full bg-black/40 hover:bg-black/60"
              >
                <BookmarkPlus className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="p-1.5 rounded-full bg-black/40 hover:bg-black/60"
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-black/40 hover:bg-black/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Media + Tap Zones */}
        <div
          className="relative flex-1 flex items-center justify-center bg-black select-none"
          onMouseDown={() => setPaused(true)}
          onMouseUp={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
        >
          {story.mediaType === 'video' ? (
            <video src={story.mediaUrl} autoPlay playsInline loop className="w-full h-full object-contain" />
          ) : (
            <img src={story.mediaUrl} alt={story.textOverlay || 'Story'} className="w-full h-full object-contain" />
          )}

          {/* Left / Right tap zones */}
          <button
            type="button"
            aria-label="Previous story"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            className="absolute inset-y-16 left-0 w-1/3 z-10"
          />
          <button
            type="button"
            aria-label="Next story"
            onClick={() => {
              if (index < localGroup.stories.length - 1) setIndex((i) => i + 1);
              else onClose();
            }}
            className="absolute inset-y-16 right-0 w-1/3 z-10"
          />

          {/* Overlays */}
          <div className="absolute inset-x-4 bottom-20 z-20 space-y-2 pointer-events-auto">
            {highlightMsg && (
              <div className="mx-auto w-fit px-3 py-1 rounded-full bg-emerald-600 text-[11px] font-bold">
                {highlightMsg}
              </div>
            )}

            {(story.textOverlay || story.stickerEmoji) && (
              <div className="mx-auto w-fit max-w-full px-3 py-1.5 rounded-xl bg-black/65 backdrop-blur text-center text-sm font-bold">
                {story.stickerEmoji && <span className="mr-1.5">{story.stickerEmoji}</span>}
                <span>{story.textOverlay}</span>
              </div>
            )}

            {/* Poll */}
            {story.poll && (
              <div className="rounded-2xl bg-black/75 border border-white/20 p-3 space-y-1.5">
                <p className="text-xs font-black">{story.poll.question}</p>
                {story.poll.options.map((opt, idx) => {
                  const count = pollVotes.filter((v) => v === idx).length;
                  const pct = totalPollVotes > 0 ? Math.round((count / totalPollVotes) * 100) : 0;
                  const chosen = myPollVote === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleVote(idx)}
                      className={`w-full text-left px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-between border ${
                        chosen ? 'border-emerald-400 bg-emerald-600/40' : 'border-white/20 bg-white/10'
                      }`}
                    >
                      <span>{opt}</span>
                      {myPollVote !== undefined && <span>{pct}%</span>}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Quiz */}
            {story.quiz && (
              <div className="rounded-2xl bg-black/75 border border-white/20 p-3 space-y-1.5">
                <p className="text-xs font-black">{story.quiz.question}</p>
                {story.quiz.options.map((opt, idx) => {
                  const isCorrect = idx === story.quiz?.correctIndex;
                  const chosen = myQuizAnswer === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleQuiz(idx)}
                      className={`w-full text-left px-3 py-1.5 rounded-xl text-xs font-bold border ${
                        myQuizAnswer !== undefined
                          ? isCorrect
                            ? 'border-emerald-400 bg-emerald-600/50'
                            : chosen
                            ? 'border-rose-400 bg-rose-600/50'
                            : 'border-white/20 bg-white/10'
                          : 'border-white/20 bg-white/10'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Countdown */}
            {story.countdown && (
              <div className="rounded-2xl bg-black/75 border border-amber-400/50 p-3 text-center">
                <p className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                  {story.countdown.title}
                </p>
                <p className="text-sm font-black mt-0.5">{countdownLabel}</p>
              </div>
            )}
          </div>
        </div>

        {/* Footer: Viewer count or Reply/Reactions */}
        <div className="p-3 bg-black/90 border-t border-white/10 flex items-center gap-2 z-20">
          {isOwner ? (
            <button
              type="button"
              onClick={() => setShowViewers((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full bg-white/10"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{story.viewerIds.length} Views · {story.replies.length} Replies</span>
            </button>
          ) : (
            <>
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleReply()}
                placeholder="Reply to story..."
                className="flex-1 bg-white/10 border border-white/20 rounded-full px-3 py-1.5 text-xs text-white placeholder:text-white/60"
              />
              <button
                type="button"
                onClick={handleReply}
                className="p-2 rounded-full bg-[#0F5B44] text-white"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
              {['❤️', '🙏', '🔥'].map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => handleReact(em)}
                  className="text-base px-1"
                >
                  {em}
                </button>
              ))}
            </>
          )}
        </div>

        {showViewers && isOwner && (
          <div className="absolute inset-x-0 bottom-12 max-h-48 overflow-y-auto bg-[#0F241D] border-t border-white/15 p-3 z-30 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Story Activity</span>
              <button type="button" onClick={() => setShowViewers(false)}>Close</button>
            </div>
            <p className="text-[11px] opacity-80">
              Viewed by {story.viewerIds.length} traveller(s) · {story.reactions.length} reaction(s)
            </p>
            {story.replies.map((r) => (
              <div key={r.id} className="text-xs bg-black/30 rounded-lg px-2.5 py-1.5">
                <span className="font-bold">@{r.username}: </span>
                <span>{r.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
