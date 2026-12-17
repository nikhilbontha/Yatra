'use client';

import React, { useState } from 'react';
import { BarChart2, Clock, HelpCircle, MapPin, Sparkles, Upload, X } from 'lucide-react';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { CommunityProfileRecord } from '@/lib/community/profile-service';
import {
  CommunityStoryItem,
  publishCommunityStory,
  StoryAudience,
  StoryInteractiveType,
} from '@/lib/community/stories-reels-service';

interface Props {
  userId: string;
  profile: CommunityProfileRecord;
  onClose: () => void;
  onCreated: (story: CommunityStoryItem) => void;
}

export function StoryCreatorModal({ userId, profile, onClose, onCreated }: Props) {
  const { darkMode } = useCommunityTheme();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [textOverlay, setTextOverlay] = useState('');
  const [stickerEmoji, setStickerEmoji] = useState('');
  const [locationTag, setLocationTag] = useState('');
  const [interactiveType, setInteractiveType] = useState<StoryInteractiveType>('none');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOpt1, setPollOpt1] = useState('Yes!');
  const [pollOpt2, setPollOpt2] = useState('Maybe later');
  const [quizQuestion, setQuizQuestion] = useState('');
  const [quizOpt1, setQuizOpt1] = useState('');
  const [quizOpt2, setQuizOpt2] = useState('');
  const [quizCorrect, setQuizCorrect] = useState(0);
  const [countdownTitle, setCountdownTitle] = useState('');
  const [countdownTarget, setCountdownTarget] = useState('');
  const [audience, setAudience] = useState<StoryAudience>('everyone');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cardClass = darkMode
    ? 'bg-[#0F241D] border-[#214539] text-[#F4EFE4]'
    : 'bg-white border-[#E5DEC9] text-[#11261E]';
  const inputClass = darkMode
    ? 'bg-[#091512] border-[#214539] text-[#F4EFE4] placeholder:text-[#86A398]'
    : 'bg-[#FAF5EA] border-[#E5DEC9] text-[#11261E] placeholder:text-[#6B7F77]';

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setError(null);
    const url = URL.createObjectURL(f);
    setPreviewUrl(url);
  };

  const handleSubmit = async () => {
    if (!file) {
      setError('Choose a photo or video (<= 30s & 15 MB) for your 24h story.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const story = await publishCommunityStory({
        userId,
        authorName: profile.displayName,
        authorUsername: profile.username,
        authorAvatarUrl: profile.avatarUrl,
        isPrivateAccount: profile.isPrivate,
        file,
        textOverlay,
        stickerEmoji,
        locationTag,
        interactiveType,
        pollQuestion,
        pollOptions: [pollOpt1, pollOpt2],
        quizQuestion,
        quizOptions: [quizOpt1, quizOpt2],
        quizCorrectIndex: quizCorrect,
        countdownTitle,
        countdownTargetIso: countdownTarget ? new Date(countdownTarget).toISOString() : undefined,
        audience,
      });
      onCreated(story);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish story');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 overflow-y-auto">
      <div className={`w-full max-w-md rounded-2xl border p-4 space-y-3 my-auto ${cardClass}`}>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black">Add 24h Travel Story</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-black/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 text-rose-800 px-3 py-2 text-xs font-semibold">
            {error}
          </div>
        )}

        <label className={`block rounded-xl border-2 border-dashed p-3 text-center cursor-pointer ${inputClass}`}>
          {previewUrl ? (
            file?.type.startsWith('video/') ? (
              <video src={previewUrl} className="w-full max-h-52 rounded-lg object-cover" controls />
            ) : (
              <img src={previewUrl} alt="Story preview" className="w-full max-h-52 rounded-lg object-cover" />
            )
          ) : (
            <div className="py-4 space-y-1">
              <Upload className="w-6 h-6 mx-auto text-[#0F5B44]" />
              <p className="text-xs font-bold">Select Photo (~500 KB JPEG) or Video (≤ 30s, 15 MB)</p>
            </div>
          )}
          <input type="file" accept="image/*,video/*" className="hidden" onChange={handleFile} />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={textOverlay}
            onChange={(e) => setTextOverlay(e.target.value)}
            placeholder="Text overlay..."
            className={`px-3 py-2 rounded-xl border text-xs ${inputClass}`}
          />
          <div className="relative">
            <MapPin className="w-3.5 h-3.5 absolute left-2.5 top-2.5 opacity-60" />
            <input
              type="text"
              value={locationTag}
              onChange={(e) => setLocationTag(e.target.value)}
              placeholder="Location tag"
              className={`w-full pl-7 pr-3 py-2 rounded-xl border text-xs ${inputClass}`}
            />
          </div>
        </div>

        {/* Sticker emojis */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-bold opacity-75">Sticker:</span>
          {['', '🏔️', '🛕', '🚂', '🌅', '🪷', '🎒', '☕'].map((em) => (
            <button
              key={em || 'none'}
              type="button"
              onClick={() => setStickerEmoji(em)}
              className={`px-2 py-1 rounded-lg text-xs border ${
                stickerEmoji === em
                  ? 'border-[#0F5B44] bg-[#0F5B44] text-white'
                  : inputClass
              }`}
            >
              {em || 'None'}
            </button>
          ))}
        </div>

        {/* Interactive Widget */}
        <div className="space-y-2">
          <p className="text-[11px] font-bold opacity-75">Interactive Sticker (Optional)</p>
          <div className="grid grid-cols-4 gap-1.5 text-[11px] font-bold">
            {(
              [
                ['none', 'None', Sparkles],
                ['poll', 'Poll', BarChart2],
                ['quiz', 'Quiz', HelpCircle],
                ['countdown', 'Timer', Clock],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setInteractiveType(k)}
                className={`py-1.5 px-2 rounded-xl border flex items-center justify-center gap-1 ${
                  interactiveType === k
                    ? 'bg-[#0F5B44] text-white border-[#0F5B44]'
                    : inputClass
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {interactiveType === 'poll' && (
            <div className="space-y-1.5 pt-1">
              <input
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask a travel question..."
                className={`w-full px-3 py-1.5 rounded-xl border text-xs ${inputClass}`}
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={pollOpt1}
                  onChange={(e) => setPollOpt1(e.target.value)}
                  placeholder="Option 1"
                  className={`px-2.5 py-1.5 rounded-xl border text-xs ${inputClass}`}
                />
                <input
                  type="text"
                  value={pollOpt2}
                  onChange={(e) => setPollOpt2(e.target.value)}
                  placeholder="Option 2"
                  className={`px-2.5 py-1.5 rounded-xl border text-xs ${inputClass}`}
                />
              </div>
            </div>
          )}

          {interactiveType === 'quiz' && (
            <div className="space-y-1.5 pt-1">
              <input
                type="text"
                value={quizQuestion}
                onChange={(e) => setQuizQuestion(e.target.value)}
                placeholder="Guess this place..."
                className={`w-full px-3 py-1.5 rounded-xl border text-xs ${inputClass}`}
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={quizOpt1}
                  onChange={(e) => setQuizOpt1(e.target.value)}
                  placeholder="Answer A"
                  className={`px-2.5 py-1.5 rounded-xl border text-xs ${inputClass}`}
                />
                <input
                  type="text"
                  value={quizOpt2}
                  onChange={(e) => setQuizOpt2(e.target.value)}
                  placeholder="Answer B"
                  className={`px-2.5 py-1.5 rounded-xl border text-xs ${inputClass}`}
                />
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span>Correct:</span>
                {[0, 1].map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setQuizCorrect(idx)}
                    className={`px-2 py-0.5 rounded-md border ${
                      quizCorrect === idx ? 'bg-[#0F5B44] text-white border-[#0F5B44]' : inputClass
                    }`}
                  >
                    Option {idx === 0 ? 'A' : 'B'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {interactiveType === 'countdown' && (
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <input
                type="text"
                value={countdownTitle}
                onChange={(e) => setCountdownTitle(e.target.value)}
                placeholder="Trip countdown title"
                className={`px-2.5 py-1.5 rounded-xl border text-xs ${inputClass}`}
              />
              <input
                type="datetime-local"
                value={countdownTarget}
                onChange={(e) => setCountdownTarget(e.target.value)}
                className={`px-2.5 py-1.5 rounded-xl border text-xs ${inputClass}`}
              />
            </div>
          )}
        </div>

        {/* Audience */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold">Audience:</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setAudience('everyone')}
              className={`px-3 py-1 rounded-full border font-bold ${
                audience === 'everyone' ? 'bg-[#0F5B44] text-white border-[#0F5B44]' : inputClass
              }`}
            >
              Everyone
            </button>
            <button
              type="button"
              onClick={() => setAudience('close_friends')}
              className={`px-3 py-1 rounded-full border font-bold ${
                audience === 'close_friends' ? 'bg-emerald-600 text-white border-emerald-600' : inputClass
              }`}
            >
              Close Friends
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleSubmit()}
          className="w-full py-2.5 rounded-xl bg-[#0F5B44] text-white text-xs font-bold disabled:opacity-60"
        >
          {submitting ? 'Publishing Story...' : 'Share Story (24h)'}
        </button>
      </div>
    </div>
  );
}
