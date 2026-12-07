'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  Download,
  Edit3,
  Globe,
  Lock,
  Phone,
  Plus,
  RotateCcw,
  Sparkles,
  Tag,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { CoverImagePickerModal } from '@/components/modals/CoverImagePickerModal';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import {
  discoverDestinationImage,
  findCanonicalDestination,
  getEffectiveDestinationImageRecord,
  getEffectiveDestinationImageUrl,
  restoreAutomaticDestinationImage,
  setManualDestinationImage,
} from '@/lib/destination-image-engine';
import { compressMediaFile } from '@/lib/media-compress';
import {
  computeTripDuration,
  type TripDraft,
  type WizardStepNumber,
} from '@/lib/trip-wizard-types';

/* ============================================================================
   STEP 05 — TRIP COVER & MEMORIES
   ============================================================================ */
export const TripCoverStep: React.FC<{
  draft: TripDraft;
  onChange: (patch: Partial<TripDraft>) => void;
}> = ({ draft, onChange }) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const mainDestObj = useMemo(() => {
    const idOrName =
      draft.mainDestinationId || draft.destinations[0]?.id || draft.destinations[0]?.name || draft.tripName;
    return findCanonicalDestination(idOrName);
  }, [draft.mainDestinationId, draft.destinations, draft.tripName]);

  // Automatic image discovery for main destination (only when imageSelectionMode === 'automatic')
  useEffect(() => {
    if (draft.imageSelectionMode !== 'automatic' || !mainDestObj) return;
    const rec = getEffectiveDestinationImageRecord(mainDestObj, `draft:${draft.draftId}`);
    if (rec.displayImageUrl && rec.displayImageUrl !== draft.coverImage) {
      onChange({
        coverImage: rec.displayImageUrl,
        coverAttribution: rec.attributionText || '',
      });
    }
    let cancelled = false;
    discoverDestinationImage(mainDestObj).then((discovered) => {
      if (!cancelled && discovered && draft.imageSelectionMode === 'automatic') {
        onChange({
          coverImage: discovered.displayImageUrl,
          coverAttribution: discovered.attributionText || '',
        });
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainDestObj?.id, draft.imageSelectionMode]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setStatusMsg('Optimizing photo...');
    try {
      const compressed = await compressMediaFile(file, 'balanced');
      if (mainDestObj) {
        setManualDestinationImage(mainDestObj.id, {
          url: compressed.optimizedDataUrl,
          provider: 'user-upload',
          scopeKey: `draft:${draft.draftId}`,
        });
      }
      onChange({
        coverImage: compressed.optimizedDataUrl,
        imageSelectionMode: 'manual',
        coverAttribution: 'Uploaded by you',
      });
      setStatusMsg(`Photo ready (${Math.round(compressed.optimizedBytes / 1024)} KB)`);
    } catch {
      setStatusMsg('Failed to process image.');
    }
  };

  const handleRestoreAutomatic = async () => {
    if (mainDestObj) {
      restoreAutomaticDestinationImage(mainDestObj.id, `draft:${draft.draftId}`);
      const rec = getEffectiveDestinationImageRecord(mainDestObj);
      onChange({
        coverImage: rec.displayImageUrl,
        imageSelectionMode: 'automatic',
        coverAttribution: rec.attributionText || '',
      });
      setStatusMsg('Restored NIKDHARA automatic image.');
    } else {
      onChange({
        coverImage: '/images/covers/india-temples.jpg',
        imageSelectionMode: 'automatic',
        coverAttribution: 'NIKDHARA Cover',
      });
    }
  };

  const destThumbs = useMemo(() => {
    const all = getCanonicalDestinations();
    return draft.destinations
      .map((d) => all.find((c) => c.id === d.id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
  }, [draft.destinations]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-serif font-black text-[#0B3528]">Trip Cover &amp; Memories</h2>
        <p className="text-xs text-[#4A5A52]">Choose a cover image for your journey.</p>
      </div>

      {/* Hero Cover Preview */}
      <div className="relative h-48 rounded-3xl overflow-hidden border border-[#E6D9C2] bg-[#0B3528] shadow-xs">
        <img
          src={draft.coverImage || '/images/covers/india-temples.jpg'}
          alt={draft.tripName || 'Trip Cover'}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#FAF1DE] text-[#0B3528] text-[10.5px] font-black shadow-xs">
          {draft.imageSelectionMode === 'automatic' ? '★ Recommended' : '✓ Custom Selected'}
        </span>
        {draft.coverAttribution && (
          <p className="absolute bottom-2.5 left-3 right-3 text-[10px] text-white/90 truncate">
            {draft.coverAttribution}
          </p>
        )}
      </div>

      {statusMsg && <p className="text-[11px] font-bold text-[#0F5B44]">{statusMsg}</p>}

      {/* Two-Option Controls */}
      <div className="space-y-2">
        <p className="text-xs font-black text-[#0B3528]">Choose Image Option</p>

        <button
          type="button"
          onClick={handleRestoreAutomatic}
          className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-3 cursor-pointer ${
            draft.imageSelectionMode === 'automatic'
              ? 'bg-[#DDF3E4]/60 border-[#0F5B44]'
              : 'bg-white border-[#E6D9C2]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-[#0F5B44]" />
            <div>
              <p className="text-xs font-black text-[#0B3528]">Automatic (Recommended)</p>
              <p className="text-[10.5px] text-gray-600">
                Original authentic photo matched for {mainDestObj?.shortName || mainDestObj?.name || 'your trip'}
              </p>
            </div>
          </div>
          {draft.imageSelectionMode === 'automatic' && <Check className="w-4 h-4 text-[#0F5B44]" />}
        </button>

        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="w-full p-3 rounded-2xl bg-white border border-[#E6D9C2] hover:border-[#0F5B44] text-left flex items-center gap-2.5 cursor-pointer"
        >
          <Globe className="w-4 h-4 text-[#0F5B44]" />
          <div>
            <p className="text-xs font-black text-[#0B3528]">Search Online</p>
            <p className="text-[10.5px] text-gray-600">Browse Wikimedia Commons, Unsplash &amp; Pexels photos</p>
          </div>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <input ref={galleryRef} type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => galleryRef.current?.click()}
            className="p-3 rounded-2xl bg-white border border-[#E6D9C2] hover:border-[#0F5B44] text-left flex items-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#0F5B44] shrink-0" />
            <div>
              <p className="text-xs font-black text-[#0B3528]">Upload Photo</p>
              <p className="text-[10px] text-gray-500">From gallery</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            className="p-3 rounded-2xl bg-white border border-[#E6D9C2] hover:border-[#0F5B44] text-left flex items-center gap-2 cursor-pointer"
          >
            <Camera className="w-4 h-4 text-[#0F5B44] shrink-0" />
            <div>
              <p className="text-xs font-black text-[#0B3528]">Capture Photo</p>
              <p className="text-[10px] text-gray-500">Take new photo</p>
            </div>
          </button>
        </div>

        {draft.imageSelectionMode === 'manual' && (
          <button
            type="button"
            onClick={handleRestoreAutomatic}
            className="w-full py-2 rounded-2xl border border-[#E6D9C2] bg-[#FAF6ED] text-xs font-bold text-[#0B3528] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore Automatic Image</span>
          </button>
        )}
      </div>

      {/* Quick Destination Thumbnails */}
      {destThumbs.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold text-[#0B3528]">From Your Selected Destinations:</p>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {destThumbs.map((d) => {
              const url = getEffectiveDestinationImageUrl(d);
              const active = draft.coverImage === url;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() =>
                    onChange({
                      coverImage: url,
                      imageSelectionMode: 'manual',
                      coverAttribution: `${d.shortName || d.name} · NIKDHARA`,
                    })
                  }
                  className={`w-16 h-16 rounded-2xl overflow-hidden shrink-0 border-2 cursor-pointer ${
                    active ? 'border-[#0B3528]' : 'border-transparent opacity-85 hover:opacity-100'
                  }`}
                >
                  <img src={url} alt={d.name} className="w-full h-full object-cover" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      <CoverImagePickerModal
        isOpen={pickerOpen}
        title="Choose Trip Cover Image"
        currentUrl={draft.coverImage}
        destinationName={mainDestObj?.name || draft.tripName}
        destinationId={mainDestObj?.id}
        scopeKey={`draft:${draft.draftId}`}
        onSelect={(url, meta) => {
          onChange({
            coverImage: url,
            imageSelectionMode: 'manual',
            coverAttribution: meta?.attribution || '',
          });
        }}
        onRestoreAutomatic={handleRestoreAutomatic}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
};

/* ============================================================================
   STEP 06 — DESCRIPTION & ADVANCED SETTINGS
   ============================================================================ */
export const AdvancedSettingsStep: React.FC<{
  draft: TripDraft;
  onChange: (patch: Partial<TripDraft>) => void;
}> = ({ draft, onChange }) => {
  const [newTag, setNewTag] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberContact, setNewMemberContact] = useState('');
  const [showEmergency, setShowEmergency] = useState(Boolean(draft.emergencyContactName));

  const addTag = () => {
    const clean = newTag.trim();
    if (!clean || draft.tags.includes(clean)) return;
    onChange({ tags: [...draft.tags, clean] });
    setNewTag('');
  };

  const addMember = () => {
    if (!newMemberName.trim()) return;
    onChange({
      invitedMembers: [
        ...draft.invitedMembers,
        {
          id: `mem-${Date.now()}`,
          name: newMemberName.trim(),
          contact: newMemberContact.trim(),
          role: 'Co-Planner',
        },
      ],
    });
    setNewMemberName('');
    setNewMemberContact('');
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-serif font-black text-[#0B3528]">Description &amp; Settings</h2>
        <p className="text-xs text-[#4A5A52]">Customize your journey notes, privacy, and alerts.</p>
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-xs font-bold text-[#0B3528]">Trip Description / Purpose</label>
          <span className="text-[10px] text-gray-500">{draft.purposeNotes.length}/500</span>
        </div>
        <textarea
          rows={3}
          maxLength={500}
          value={draft.purposeNotes}
          onChange={(e) => onChange({ purposeNotes: e.target.value })}
          placeholder="Goals, darshan timings to note, or special instructions..."
          className="w-full px-3.5 py-2.5 rounded-2xl border border-[#E6D9C2] bg-white text-xs text-[#0B3528]"
        />
      </div>

      {/* Trip Visibility */}
      <div className="space-y-1.5">
        <label className="text-xs font-bold text-[#0B3528] block">Trip Visibility</label>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onChange({ visibility: 'private' })}
            className={`p-3 rounded-2xl border text-left cursor-pointer ${
              draft.visibility === 'private'
                ? 'bg-[#0B3528] text-white border-[#0B3528]'
                : 'bg-white text-[#0B3528] border-[#E6D9C2]'
            }`}
          >
            <div className="flex items-center gap-1.5 font-black text-xs">
              <Lock className="w-3.5 h-3.5" />
              <span>Private</span>
            </div>
            <p className={`text-[10px] mt-0.5 ${draft.visibility === 'private' ? 'text-emerald-100' : 'text-gray-500'}`}>
              Only you can view
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChange({ visibility: 'shared' })}
            className={`p-3 rounded-2xl border text-left cursor-pointer ${
              draft.visibility === 'shared'
                ? 'bg-[#0B3528] text-white border-[#0B3528]'
                : 'bg-white text-[#0B3528] border-[#E6D9C2]'
            }`}
          >
            <div className="flex items-center gap-1.5 font-black text-xs">
              <Users className="w-3.5 h-3.5" />
              <span>Shared</span>
            </div>
            <p className={`text-[10px] mt-0.5 ${draft.visibility === 'shared' ? 'text-emerald-100' : 'text-gray-500'}`}>
              With invited members
            </p>
          </button>
        </div>
      </div>

      {/* Group Settings when Shared */}
      {draft.visibility === 'shared' && (
        <div className="p-3 rounded-2xl bg-white border border-[#E6D9C2] space-y-2.5 text-xs">
          <p className="font-black text-[#0B3528]">Invite Travellers &amp; Group Permissions</p>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newMemberName}
              onChange={(e) => setNewMemberName(e.target.value)}
              placeholder="Member name"
              className="flex-1 px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
            />
            <input
              type="text"
              value={newMemberContact}
              onChange={(e) => setNewMemberContact(e.target.value)}
              placeholder="Email or phone"
              className="flex-1 px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
            />
            <button
              type="button"
              onClick={addMember}
              className="px-3 py-1.5 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer"
            >
              Invite
            </button>
          </div>
          {draft.invitedMembers.map((m) => (
            <div key={m.id} className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#FAF6ED]">
              <span className="font-bold text-[#0B3528]">{m.name} {m.contact ? `(${m.contact})` : ''}</span>
              <button
                type="button"
                onClick={() => onChange({ invitedMembers: draft.invitedMembers.filter((x) => x.id !== m.id) })}
                className="text-rose-600 font-bold cursor-pointer"
              >
                Remove
              </button>
            </div>
          ))}
          <div className="flex flex-wrap gap-3 pt-1">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.sharedExpensesEnabled}
                onChange={(e) => onChange({ sharedExpensesEnabled: e.target.checked })}
              />
              <span>Shared Expenses</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.sharedAlbumsEnabled}
                onChange={(e) => onChange({ sharedAlbumsEnabled: e.target.checked })}
              />
              <span>Shared Albums</span>
            </label>
          </div>
        </div>
      )}

      {/* Offline & Notifications */}
      <div className="p-3 rounded-2xl bg-white border border-[#E6D9C2] space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 font-bold text-[#0B3528]">
            <Download className="w-4 h-4 text-[#0F5B44]" />
            <span>Offline Access (Download)</span>
          </span>
          <input
            type="checkbox"
            checked={draft.offlineDownloadEnabled}
            onChange={(e) => onChange({ offlineDownloadEnabled: e.target.checked })}
            className="w-4 h-4 accent-[#0B3528]"
          />
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 font-bold text-[#0B3528]">
            <Bell className="w-4 h-4 text-[#0F5B44]" />
            <span>Trip Reminders &amp; Notifications</span>
          </span>
          <input
            type="checkbox"
            checked={draft.notificationsEnabled}
            onChange={(e) => onChange({ notificationsEnabled: e.target.checked })}
            className="w-4 h-4 accent-[#0B3528]"
          />
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowEmergency((v) => !v)}
            className="flex items-center gap-2 font-bold text-[#0B3528] cursor-pointer"
          >
            <Phone className="w-4 h-4 text-[#0F5B44]" />
            <span>Emergency Contact (Optional &amp; Private)</span>
          </button>
          {showEmergency && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
              <input
                type="text"
                value={draft.emergencyContactName}
                onChange={(e) => onChange({ emergencyContactName: e.target.value })}
                placeholder="Contact Name"
                className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
              />
              <input
                type="text"
                value={draft.emergencyContactRelation}
                onChange={(e) => onChange({ emergencyContactRelation: e.target.value })}
                placeholder="Relationship"
                className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
              />
              <input
                type="tel"
                value={draft.emergencyContactPhone}
                onChange={(e) => onChange({ emergencyContactPhone: e.target.value })}
                placeholder="Phone Number"
                className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Tags & Status */}
      <div className="p-3 rounded-2xl bg-white border border-[#E6D9C2] space-y-2.5 text-xs">
        <div className="flex items-center gap-2 font-bold text-[#0B3528]">
          <Tag className="w-4 h-4 text-[#0F5B44]" />
          <span>Tags / Labels</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {draft.tags.map((t) => (
            <span
              key={t}
              className="px-2.5 py-1 rounded-full bg-[#FAF1DE] border border-[#D4AF37]/50 text-[11px] font-bold text-[#0B3528] flex items-center gap-1"
            >
              {t}
              <button
                type="button"
                onClick={() => onChange({ tags: draft.tags.filter((x) => x !== t) })}
                className="text-gray-500 hover:text-rose-600 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addTag();
              }
            }}
            placeholder="Add tag..."
            className="flex-1 px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
          />
          <button
            type="button"
            onClick={addTag}
            className="px-3 py-1.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] font-bold text-[#0B3528] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="pt-1">
          <label className="font-bold text-[#0B3528] block mb-1">Trip Status</label>
          <select
            value={draft.tripStatus}
            onChange={(e) => onChange({ tripStatus: e.target.value as 'planning' | 'upcoming' })}
            className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold text-[#0B3528]"
          >
            <option value="planning">Planning</option>
            <option value="upcoming">Upcoming</option>
          </select>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   STEP 07 — REVIEW & CREATE TRIP
   ============================================================================ */
export const TripReviewStep: React.FC<{
  draft: TripDraft;
  onChange: (patch: Partial<TripDraft>) => void;
  onJumpToStep: (step: WizardStepNumber) => void;
  errors: string[];
}> = ({ draft, onChange, onJumpToStep, errors }) => {
  const duration = computeTripDuration(draft.startDate, draft.endDate);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-serif font-black text-[#0B3528]">Review &amp; Create Trip</h2>
        <p className="text-xs text-[#4A5A52]">Your journey is almost ready! Review your trip details.</p>
      </div>

      {errors.length > 0 && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-0.5">
          {errors.map((e) => (
            <p key={e}>• {e}</p>
          ))}
        </div>
      )}

      {/* Cover Hero Card */}
      <div className="relative h-40 rounded-3xl overflow-hidden border border-[#E6D9C2] bg-[#0B3528]">
        <img
          src={draft.coverImage || '/images/covers/india-temples.jpg'}
          alt={draft.tripName || 'Trip Cover'}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
        <button
          type="button"
          onClick={() => onJumpToStep(5)}
          aria-label="Edit Cover"
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 text-[#0B3528] flex items-center justify-center shadow-sm cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
        </button>
        <div className="absolute bottom-3 left-4 right-4 text-white">
          <h3 className="text-base font-serif font-black truncate">{draft.tripName || 'Untitled Yatra'}</h3>
          <div className="flex items-center gap-2 text-[10.5px] text-amber-200 font-bold mt-0.5">
            <span>{draft.tripType}</span>
            {duration.valid && <span>• {duration.days} Days</span>}
          </div>
        </div>
      </div>

      {/* Summary Rows with Edit Jumps */}
      <div className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] space-y-2.5 text-xs">
        <div className="flex items-center justify-between border-b border-[#E6D9C2]/60 pb-2">
          <span className="font-black text-[#0B3528]">Trip Summary</span>
          <button
            type="button"
            onClick={() => onJumpToStep(1)}
            className="text-[11px] font-bold text-[#0F5B44] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Edit3 className="w-3 h-3" />
            <span>Edit</span>
          </button>
        </div>

        {[
          { label: 'From', val: draft.startingCity || '—', step: 1 as WizardStepNumber },
          {
            label: `Destinations (${draft.destinations.length})`,
            val: draft.destinations.length > 0 ? draft.destinations.map((d) => d.name).join(' → ') : 'None selected',
            step: 2 as WizardStepNumber,
          },
          {
            label: 'Dates',
            val: duration.valid ? `${draft.startDate} to ${draft.endDate} (${duration.days}d)` : 'Not set',
            step: 1 as WizardStepNumber,
          },
          {
            label: 'Travellers',
            val: `${draft.travellersCount} (${draft.travellerType})`,
            step: 3 as WizardStepNumber,
          },
          {
            label: 'Budget',
            val: `₹${draft.totalBudget.toLocaleString('en-IN')} (Reserve: ₹${draft.emergencyReserve.toLocaleString('en-IN')})`,
            step: 4 as WizardStepNumber,
          },
          {
            label: 'Transport',
            val: draft.transportPreferences.join(', '),
            step: 3 as WizardStepNumber,
          },
          {
            label: 'Stay',
            val: draft.accommodationPreference,
            step: 3 as WizardStepNumber,
          },
          {
            label: 'Visibility',
            val: draft.visibility === 'private' ? 'Private' : `Shared (${draft.invitedMembers.length} invited)`,
            step: 6 as WizardStepNumber,
          },
        ].map((row) => (
          <div key={row.label} className="flex items-start justify-between gap-2">
            <span className="text-gray-500 shrink-0">{row.label}</span>
            <button
              type="button"
              onClick={() => onJumpToStep(row.step)}
              className="font-bold text-[#0B3528] text-right hover:text-[#0F5B44] cursor-pointer"
            >
              {row.val}
            </button>
          </div>
        ))}
      </div>

      {/* Optional AI Itinerary Checkbox */}
      <label className="p-3.5 rounded-2xl bg-[#DDF3E4]/60 border border-[#0F5B44]/30 flex items-start gap-2.5 cursor-pointer text-xs">
        <input
          type="checkbox"
          checked={draft.generateAiItinerary}
          onChange={(e) => onChange({ generateAiItinerary: e.target.checked })}
          className="mt-0.5 w-4 h-4 accent-[#0B3528]"
        />
        <div>
          <p className="font-black text-[#0B3528]">Generate Suggested Day-Wise Itinerary</p>
          <p className="text-[10.5px] text-[#3b4d45] mt-0.5">
            Creates estimated day-wise structure from your destinations and pace. Live schedules, fares, and temple timings are never invented.
          </p>
        </div>
      </label>
    </div>
  );
};
