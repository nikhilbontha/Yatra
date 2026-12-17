'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  RotateCw,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { syncSessionFromSupabaseUser } from '@/lib/auth';
import { getAllTrips } from '@/lib/db';
import type { Trip } from '@/types/trip';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { getCommunityProfile, CommunityProfileRecord } from '@/lib/community/profile-service';
import { searchPlacesForHub } from '@/lib/community/places-hub-service';
import {
  CropAspect,
  deletePostDraft,
  FilterPreset,
  listPostDrafts,
  MediaEditSettings,
  PostDraftRecord,
  PostVisibility,
  processPhotoForCommunity,
  publishCommunityPost,
  savePostDraft,
  validateVideoForCommunity,
} from '@/lib/community/posts-feed-service';

interface ComposerMediaItem {
  id: string;
  file: File;
  mediaType: 'photo' | 'video';
  previewUrl: string;
  blob: Blob;
  width?: number;
  height?: number;
  durationSec?: number;
  settings: MediaEditSettings;
}

const DEFAULT_SETTINGS: MediaEditSettings = {
  aspect: '1:1',
  rotateDeg: 0,
  filter: 'none',
  brightness: 100,
  contrast: 100,
  saturation: 100,
  altText: '',
};

export default function CommunityCreatePage() {
  const { darkMode } = useCommunityTheme();
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<CommunityProfileRecord | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [drafts, setDrafts] = useState<PostDraftRecord[]>([]);

  const [mediaItems, setMediaItems] = useState<ComposerMediaItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [caption, setCaption] = useState('');
  const [placeQuery, setPlaceQuery] = useState('');
  const [selectedPlace, setSelectedPlace] = useState<{ id: string; name: string } | null>(null);
  const [selectedTripId, setSelectedTripId] = useState('');
  const [peopleTagsInput, setPeopleTagsInput] = useState('');
  const [visibility, setVisibility] = useState<PostVisibility>('public');
  const [allowComments, setAllowComments] = useState(true);
  const [hideLikeCount, setHideLikeCount] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('');

  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;
    sb.auth.getUser().then(async ({ data }) => {
      if (!data?.user) return;
      syncSessionFromSupabaseUser(data.user);
      setUserId(data.user.id);
      const [prof, userTrips] = await Promise.all([
        getCommunityProfile(data.user.id),
        getAllTrips().catch(() => []),
      ]);
      setProfile(prof);
      setTrips(userTrips);
      setDrafts(listPostDrafts(data.user.id));
    });
  }, []);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const remaining = 10 - mediaItems.length;
    const chosen = Array.from(files).slice(0, Math.max(0, remaining));
    if (files.length > remaining) {
      setError('Maximum 10 photos/videos allowed per post.');
    }

    setBusy(true);
    try {
      const next: ComposerMediaItem[] = [];
      for (const file of chosen) {
        const isVid = file.type.startsWith('video/');
        if (isVid) {
          const v = await validateVideoForCommunity(file);
          next.push({
            id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            file,
            mediaType: 'video',
            previewUrl: URL.createObjectURL(file),
            blob: file,
            durationSec: v.durationSec,
            settings: { ...DEFAULT_SETTINGS },
          });
        } else {
          const p = await processPhotoForCommunity(file, DEFAULT_SETTINGS);
          next.push({
            id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            file,
            mediaType: 'photo',
            previewUrl: p.previewUrl,
            blob: p.blob,
            width: p.width,
            height: p.height,
            settings: { ...DEFAULT_SETTINGS },
          });
        }
      }
      setMediaItems((prev) => [...prev, ...next]);
    } catch (err: any) {
      setError(err?.message || 'Could not process selected media.');
    } finally {
      setBusy(false);
    }
  };

  const updateSelectedPhotoSettings = async (patch: Partial<MediaEditSettings>) => {
    const item = mediaItems[selectedIdx];
    if (!item) return;
    const nextSettings = { ...item.settings, ...patch };
    if (item.mediaType === 'photo') {
      const reprocessed = await processPhotoForCommunity(item.file, nextSettings);
      setMediaItems((prev) =>
        prev.map((m, idx) =>
          idx === selectedIdx
            ? {
                ...m,
                settings: nextSettings,
                previewUrl: reprocessed.previewUrl,
                blob: reprocessed.blob,
                width: reprocessed.width,
                height: reprocessed.height,
              }
            : m
        )
      );
    } else {
      setMediaItems((prev) =>
        prev.map((m, idx) => (idx === selectedIdx ? { ...m, settings: nextSettings } : m))
      );
    }
  };

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= mediaItems.length) return;
    const copy = [...mediaItems];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    setMediaItems(copy);
    setSelectedIdx(to);
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !profile) {
      setError('Please sign in and complete onboarding first.');
      return;
    }
    setError(null);
    setBusy(true);
    setUploadProgress('Compressing & uploading media securely...');
    try {
      const chosenTrip = trips.find((t) => t.id === selectedTripId);
      await publishCommunityPost({
        userId,
        authorName: profile.displayName,
        authorUsername: profile.username,
        authorAvatar: profile.avatarUrl,
        authorIsPrivate: profile.isPrivate,
        caption,
        visibility,
        placeId: selectedPlace?.id,
        placeName: selectedPlace?.name,
        tripId: chosenTrip?.id,
        tripTitle: chosenTrip?.title,
        peopleTags: peopleTagsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        allowComments,
        hideLikeCount,
        scheduledAt: scheduledAt || undefined,
        mediaFiles: mediaItems.map((m) => ({
          blob: m.blob,
          previewUrl: m.previewUrl,
          mediaType: m.mediaType,
          altText: m.settings.altText,
          width: m.width,
          height: m.height,
          durationSec: m.durationSec,
        })),
      });
      router.push('/community');
    } catch (err: any) {
      setError(err?.message || 'Upload failed. Tap Publish to retry.');
    } finally {
      setBusy(false);
      setUploadProgress(null);
    }
  };

  const cardClass = darkMode
    ? 'border-[#1E3B32] bg-[#0F231E] text-[#F5EFE2]'
    : 'border-[#E2D5BD] bg-white text-[#0B3528]';

  if (!userId) {
    return (
      <div className={`rounded-3xl border p-8 text-center space-y-3 ${cardClass}`}>
        <h1 className="text-base font-black font-serif">Sign in to Create a Post</h1>
        <Link href="/community" className="inline-block px-4 py-2 rounded-full bg-[#0F5B44] text-white text-xs font-bold">
          Go to Community Home
        </Link>
      </div>
    );
  }

  const activeMedia = mediaItems[selectedIdx];
  const placeSuggestions = placeQuery.trim() ? searchPlacesForHub(placeQuery, 6) : [];

  return (
    <form onSubmit={handlePublish} className={`rounded-3xl border p-4 sm:p-6 space-y-4 shadow-xs ${cardClass}`}>
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-black font-serif">Create Travel Post</h1>
        <span className="text-[11px] font-bold opacity-75">{mediaItems.length}/10 files</span>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 text-rose-800 px-3 py-2 text-xs font-bold">
          {error}
        </div>
      )}
      {uploadProgress && (
        <div className="rounded-xl bg-[#0F5B44] text-white px-3 py-2 text-xs font-bold">
          {uploadProgress}
        </div>
      )}

      {/* Media Picker */}
      <label className="block rounded-2xl border-2 border-dashed border-[#0F5B44]/40 p-4 text-center cursor-pointer hover:bg-[#0F5B44]/5">
        <ImagePlus className="w-6 h-6 mx-auto text-[#0F5B44] mb-1" />
        <p className="text-xs font-bold">Add up to 10 Photos or Videos</p>
        <p className="text-[10.5px] opacity-70">Photos ~500 KB JPEG · Videos ≤ 30s &amp; 15 MB</p>
        <input
          type="file"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={(e) => void handleFilesSelected(e.target.files)}
        />
      </label>

      {/* Media Preview, Reorder & Editor */}
      {mediaItems.length > 0 && activeMedia && (
        <div className="space-y-3">
          <div className="relative rounded-2xl overflow-hidden bg-black/10 aspect-square sm:aspect-[4/3]">
            {activeMedia.mediaType === 'video' ? (
              <video src={activeMedia.previewUrl} controls className="w-full h-full object-cover" />
            ) : (
              <img
                src={activeMedia.previewUrl}
                alt={activeMedia.settings.altText || 'Preview'}
                className="w-full h-full object-cover"
              />
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {mediaItems.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`relative w-14 h-14 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer ${
                  idx === selectedIdx ? 'border-[#0F5B44]' : 'border-transparent opacity-70'
                }`}
              >
                {m.mediaType === 'video' ? (
                  <video src={m.previewUrl} className="w-full h-full object-cover" />
                ) : (
                  <img src={m.previewUrl} alt="" className="w-full h-full object-cover" />
                )}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => moveItem(selectedIdx, selectedIdx - 1)}
              className="px-2.5 py-1 rounded-lg border border-[#E2D5BD] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" /> Left
            </button>
            <button
              type="button"
              onClick={() => moveItem(selectedIdx, selectedIdx + 1)}
              className="px-2.5 py-1 rounded-lg border border-[#E2D5BD] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              Right <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setMediaItems((prev) => prev.filter((_, i) => i !== selectedIdx));
                setSelectedIdx(0);
              }}
              className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Remove
            </button>
          </div>

          {activeMedia.mediaType === 'photo' && (
            <div className="p-3 rounded-2xl border border-[#E2D5BD] dark:border-[#1E3B32] space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['1:1', '4:5', '16:9'] as CropAspect[]).map((asp) => (
                  <button
                    key={asp}
                    type="button"
                    onClick={() => void updateSelectedPhotoSettings({ aspect: asp })}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      activeMedia.settings.aspect === asp ? 'bg-[#0F5B44] text-white' : 'border border-[#E2D5BD]'
                    }`}
                  >
                    {asp}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    void updateSelectedPhotoSettings({
                      rotateDeg: (activeMedia.settings.rotateDeg + 90) % 360,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg border border-[#E2D5BD] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" /> Rotate
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['none', 'warm', 'forest', 'mono', 'golden'] as FilterPreset[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => void updateSelectedPhotoSettings({ filter: f })}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize cursor-pointer ${
                      activeMedia.settings.filter === f ? 'bg-[#0F5B44] text-white' : 'border border-[#E2D5BD]'
                    }`}
                  >
                    {f === 'none' ? 'Original' : f}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2 text-[10px]">
                <label>
                  Brightness
                  <input
                    type="range"
                    min={60}
                    max={140}
                    value={activeMedia.settings.brightness}
                    onChange={(e) =>
                      void updateSelectedPhotoSettings({ brightness: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </label>
                <label>
                  Contrast
                  <input
                    type="range"
                    min={60}
                    max={140}
                    value={activeMedia.settings.contrast}
                    onChange={(e) =>
                      void updateSelectedPhotoSettings({ contrast: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </label>
                <label>
                  Saturation
                  <input
                    type="range"
                    min={0}
                    max={180}
                    value={activeMedia.settings.saturation}
                    onChange={(e) =>
                      void updateSelectedPhotoSettings({ saturation: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </label>
              </div>
              <input
                type="text"
                value={activeMedia.settings.altText}
                onChange={(e) => void updateSelectedPhotoSettings({ altText: e.target.value })}
                placeholder="Alt text for accessibility (describe the photo)..."
                className="w-full rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent px-3 py-1.5 text-xs"
              />
            </div>
          )}
        </div>
      )}

      {/* Caption & Tags */}
      <textarea
        rows={3}
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Write your travel story, #hashtags, and @mentions..."
        className="w-full rounded-2xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent p-3 text-xs"
      />

      {/* Place & Trip Tagging */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="relative">
          <label className="block text-[11px] font-bold mb-1">Tag Bharat Destination</label>
          <input
            type="text"
            value={selectedPlace ? selectedPlace.name : placeQuery}
            onChange={(e) => {
              setSelectedPlace(null);
              setPlaceQuery(e.target.value);
            }}
            placeholder="Search destination..."
            className="w-full rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent px-3 py-2 text-xs"
          />
          {placeSuggestions.length > 0 && !selectedPlace && (
            <div className={`absolute z-20 mt-1 w-full rounded-xl border shadow-lg ${cardClass}`}>
              {placeSuggestions.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPlace({ id: p.id, name: p.name });
                    setPlaceQuery('');
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs hover:bg-black/5 cursor-pointer"
                >
                  {p.name} ({p.state})
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-bold mb-1">Link NIKDHARA Trip</label>
          <select
            value={selectedTripId}
            onChange={(e) => setSelectedTripId(e.target.value)}
            className="w-full rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent px-3 py-2 text-xs"
          >
            <option value="">None</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Audience, People Tags & Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div>
          <label className="block text-[11px] font-bold mb-1">Audience</label>
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as PostVisibility)}
            className="w-full rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent px-3 py-2 text-xs font-bold"
          >
            <option value="public">Everyone (Public)</option>
            <option value="followers">Followers Only (Private Storage)</option>
            <option value="close_friends">Close Friends (Private Storage)</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold mb-1">Tag Travellers (comma-separated)</label>
          <input
            type="text"
            value={peopleTagsInput}
            onChange={(e) => setPeopleTagsInput(e.target.value)}
            placeholder="@aarav, @meera"
            className="w-full rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent px-3 py-2 text-xs"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs">
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={!allowComments}
            onChange={(e) => setAllowComments(!e.target.checked)}
          />
          <span>Turn off comments</span>
        </label>
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={hideLikeCount}
            onChange={(e) => setHideLikeCount(e.target.checked)}
          />
          <span>Hide like count</span>
        </label>
        <label className="inline-flex items-center gap-1.5">
          <span>Schedule:</span>
          <input
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
            className="rounded-lg border border-[#E2D5BD] px-2 py-1 text-[11px]"
          />
        </label>
      </div>

      {/* Drafts & Publish */}
      <div className="flex flex-wrap items-center gap-2 pt-2">
        <button
          type="button"
          onClick={() => {
            if (!userId) return;
            savePostDraft(userId, {
              id: `draft-${Date.now()}`,
              caption,
              placeId: selectedPlace?.id,
              placeName: selectedPlace?.name,
              tripId: selectedTripId,
              visibility,
              allowComments,
              hideLikeCount,
              scheduledAt,
              updatedAt: new Date().toISOString(),
            });
            setDrafts(listPostDrafts(userId));
          }}
          className="px-4 py-2.5 rounded-full border border-[#E2D5BD] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" /> Save Draft ({drafts.length})
        </button>

        <button
          type="submit"
          disabled={busy || mediaItems.length === 0}
          className="flex-1 py-2.5 px-4 rounded-full bg-[#0F5B44] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{busy ? 'Publishing...' : 'Publish Post'}</span>
        </button>
      </div>

      {drafts.length > 0 && (
        <div className="pt-2 border-t border-[#E2D5BD] dark:border-[#1E3B32] space-y-1.5 text-xs">
          <p className="font-bold text-[11px] opacity-75">Saved Drafts</p>
          {drafts.map((d) => (
            <div key={d.id} className="flex items-center justify-between gap-2 py-1">
              <button
                type="button"
                onClick={() => {
                  setCaption(d.caption);
                  if (d.placeId && d.placeName) setSelectedPlace({ id: d.placeId, name: d.placeName });
                  if (d.tripId) setSelectedTripId(d.tripId);
                  setVisibility(d.visibility);
                  setAllowComments(d.allowComments);
                  setHideLikeCount(d.hideLikeCount);
                }}
                className="text-left truncate font-semibold underline cursor-pointer"
              >
                {d.caption || 'Untitled draft'}
              </button>
              <button
                type="button"
                onClick={() => {
                  deletePostDraft(userId, d.id);
                  setDrafts(listPostDrafts(userId));
                }}
                className="text-rose-600 text-[11px] font-bold cursor-pointer"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </form>
  );
}
