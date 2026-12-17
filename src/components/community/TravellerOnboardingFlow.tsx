'use client';

import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Loader2, Shield, Sparkles } from 'lucide-react';
import {
  checkUsernameAvailable,
  CommunityProfileRecord,
  cropAndCompressAvatar,
  LANGUAGE_CHOICES,
  normalizeUsername,
  TRAVEL_STYLE_OPTIONS,
  uploadCommunityAvatar,
  upsertCommunityProfile,
  validateMinimumAge,
} from '@/lib/community/profile-service';
import { useCommunityTheme } from './CommunityThemeContext';

interface TravellerOnboardingFlowProps {
  userId: string;
  defaultDisplayName?: string;
  existingProfile?: CommunityProfileRecord | null;
  onComplete: (profile: CommunityProfileRecord) => void;
}

export const TravellerOnboardingFlow: React.FC<TravellerOnboardingFlowProps> = ({
  userId,
  defaultDisplayName = 'Traveller',
  existingProfile,
  onComplete,
}) => {
  const { darkMode } = useCommunityTheme();

  const [username, setUsername] = useState(
    existingProfile?.username || normalizeUsername(defaultDisplayName) || ''
  );
  const [usernameState, setUsernameState] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string;
  }>({ checking: false });

  const [displayName, setDisplayName] = useState(
    existingProfile?.displayName || defaultDisplayName
  );
  const [bio, setBio] = useState(existingProfile?.bio || '');
  const [dob, setDob] = useState(existingProfile?.dob || '');
  const [homeCity, setHomeCity] = useState(existingProfile?.homeCity || '');
  const [languages, setLanguages] = useState<string[]>(
    existingProfile?.languages?.length ? existingProfile.languages : ['en']
  );
  const [travelStyle, setTravelStyle] = useState<string[]>(
    existingProfile?.travelStyle || ['Pilgrimage']
  );
  const [budgetRange, setBudgetRange] = useState<CommunityProfileRecord['budgetRange']>(
    existingProfile?.budgetRange || 'Balanced'
  );
  const [isPrivate, setIsPrivate] = useState(Boolean(existingProfile?.isPrivate));
  const [acceptedTerms, setAcceptedTerms] = useState(Boolean(existingProfile?.termsAcceptedAt));

  // Avatar crop state
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarZoom, setAvatarZoom] = useState(1);
  const [avatarPreview, setAvatarPreview] = useState<string | undefined>(
    existingProfile?.avatarUrl
  );
  const [avatarBlob, setAvatarBlob] = useState<Blob | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!username) {
      setUsernameState({ checking: false, available: false, reason: 'Username is required.' });
      return;
    }
    let active = true;
    setUsernameState({ checking: true });
    const timer = setTimeout(async () => {
      const res = await checkUsernameAvailable(username, userId);
      if (active) {
        setUsernameState({ checking: false, available: res.available, reason: res.reason });
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [username, userId]);

  useEffect(() => {
    if (!avatarFile) return;
    let active = true;
    cropAndCompressAvatar(avatarFile, avatarZoom, 0, 0)
      .then(({ blob, previewUrl }) => {
        if (!active) return;
        setAvatarBlob(blob);
        setAvatarPreview(previewUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [avatarFile, avatarZoom]);

  const toggleItem = (list: string[], setList: (v: string[]) => void, val: string) => {
    setList(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const uCheck = await checkUsernameAvailable(username, userId);
    if (!uCheck.available) {
      setError(uCheck.reason || 'Choose a valid unique username.');
      return;
    }
    const ageCheck = validateMinimumAge(dob, 13);
    if (!ageCheck.valid) {
      setError(ageCheck.message || 'Valid date of birth is required.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the NIKDHARA Terms & Community Guidelines to continue.');
      return;
    }

    setSaving(true);
    try {
      let finalAvatarUrl = existingProfile?.avatarUrl || avatarPreview;
      if (avatarBlob) {
        const uploadedUrl = await uploadCommunityAvatar(userId, avatarBlob, isPrivate);
        if (uploadedUrl) finalAvatarUrl = uploadedUrl;
      }

      const saved = await upsertCommunityProfile({
        userId,
        username: normalizeUsername(username),
        displayName: displayName.trim() || username,
        avatarUrl: finalAvatarUrl,
        bio: bio.trim(),
        websiteUrl: existingProfile?.websiteUrl || '',
        homeCity: homeCity.trim(),
        dob,
        languages: languages.length > 0 ? languages : ['en'],
        travelStyle,
        budgetRange,
        wishlistPlaces: existingProfile?.wishlistPlaces || [],
        visitedPlaces: existingProfile?.visitedPlaces || [],
        isPrivate,
        isVerified: Boolean(existingProfile?.isVerified),
        isProfessional: Boolean(existingProfile?.isProfessional),
        termsAcceptedAt: existingProfile?.termsAcceptedAt || new Date().toISOString(),
      });
      onComplete(saved.profile);
    } catch (err: any) {
      setError(err?.message || 'Could not save traveller profile.');
    } finally {
      setSaving(false);
    }
  };

  const cardClass = darkMode
    ? 'border-[#1E3B32] bg-[#0F231E] text-[#F5EFE2]'
    : 'border-[#E2D5BD] bg-white text-[#0B3528]';
  const inputClass = darkMode
    ? 'bg-[#091512] border-[#1E3B32] text-[#F5EFE2]'
    : 'bg-[#FAF5EA] border-[#E2D5BD] text-[#0B3528]';

  return (
    <form onSubmit={handleSubmit} className={`rounded-3xl border p-5 sm:p-6 space-y-4 shadow-xs ${cardClass}`}>
      <div className="space-y-1">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#167946]">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Traveller Onboarding</span>
        </div>
        <h2 className="text-lg font-black font-serif">Set up your NIKDHARA Profile</h2>
        <p className="text-xs opacity-75">
          Choose your unique @username, travel interests, and privacy preference.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 text-rose-800 px-3 py-2 text-xs font-bold">
          {error}
        </div>
      )}

      {/* Avatar 1:1 Cropper */}
      <div className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-[#0F5B44] bg-[#FAF5EA] flex items-center justify-center shrink-0">
          {avatarPreview ? (
            <img src={avatarPreview} alt="Avatar preview" className="w-full h-full object-cover" />
          ) : (
            <Camera className="w-6 h-6 text-[#0F5B44]" />
          )}
        </div>
        <div className="flex-1 space-y-1.5">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold cursor-pointer">
            <Camera className="w-3.5 h-3.5" />
            <span>Upload &amp; Crop Photo</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setAvatarFile(f);
                  setAvatarZoom(1);
                }
              }}
            />
          </label>
          {avatarFile && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold opacity-75">Crop Zoom</span>
              <input
                type="range"
                min={1}
                max={2.4}
                step={0.1}
                value={avatarZoom}
                onChange={(e) => setAvatarZoom(parseFloat(e.target.value))}
                className="w-32"
              />
            </div>
          )}
        </div>
      </div>

      {/* Username & Display Name */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-bold mb-1">Unique Username</label>
          <div className="relative">
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(normalizeUsername(e.target.value))}
              placeholder="e.g. nikhil.yatra"
              className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputClass}`}
            />
          </div>
          <p className="text-[10px] mt-1 font-semibold">
            {usernameState.checking ? (
              <span className="inline-flex items-center gap-1 opacity-75">
                <Loader2 className="w-3 h-3 animate-spin" /> Checking availability...
              </span>
            ) : usernameState.available ? (
              <span className="text-[#167946] inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> @{username} is available
              </span>
            ) : (
              <span className="text-rose-600">{usernameState.reason}</span>
            )}
          </p>
        </div>
        <div>
          <label className="block text-[11px] font-bold mb-1">Display Name</label>
          <input
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your Name"
            className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${inputClass}`}
          />
        </div>
      </div>

      {/* DOB (Age Check) & Home City */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-bold mb-1">Date of Birth (Min age 13)</label>
          <input
            type="date"
            required
            value={dob}
            onChange={(e) => setDob(e.target.value)}
            className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${inputClass}`}
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold mb-1">Home City</label>
          <input
            type="text"
            value={homeCity}
            onChange={(e) => setHomeCity(e.target.value)}
            placeholder="e.g. Hyderabad, Telangana"
            className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${inputClass}`}
          />
        </div>
      </div>

      {/* Bio */}
      <div>
        <label className="block text-[11px] font-bold mb-1">Short Travel Bio</label>
        <textarea
          rows={2}
          maxLength={160}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Tell travellers what journeys you love across Bharat..."
          className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${inputClass}`}
        />
      </div>

      {/* Languages */}
      <div>
        <span className="block text-[11px] font-bold mb-1.5">Preferred Languages</span>
        <div className="flex flex-wrap gap-1.5">
          {LANGUAGE_CHOICES.map((lang) => {
            const active = languages.includes(lang.code);
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => toggleItem(languages, setLanguages, lang.code)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                  active
                    ? 'bg-[#0F5B44] text-white border-[#0F5B44]'
                    : darkMode
                      ? 'border-[#1E3B32] text-[#F5EFE2]'
                      : 'border-[#E2D5BD] text-[#0B3528]'
                }`}
              >
                {lang.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Travel Style */}
      <div>
        <span className="block text-[11px] font-bold mb-1.5">Travel Style</span>
        <div className="flex flex-wrap gap-1.5">
          {TRAVEL_STYLE_OPTIONS.map((style) => {
            const active = travelStyle.includes(style);
            return (
              <button
                key={style}
                type="button"
                onClick={() => toggleItem(travelStyle, setTravelStyle, style)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                  active
                    ? 'bg-[#0F5B44] text-white border-[#0F5B44]'
                    : darkMode
                      ? 'border-[#1E3B32] text-[#F5EFE2]'
                      : 'border-[#E2D5BD] text-[#0B3528]'
                }`}
              >
                {style}
              </button>
            );
          })}
        </div>
      </div>

      {/* Budget Range & Account Privacy */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-bold mb-1">Typical Budget Range</label>
          <select
            value={budgetRange}
            onChange={(e) => setBudgetRange(e.target.value as CommunityProfileRecord['budgetRange'])}
            className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputClass}`}
          >
            <option value="Budget">Budget</option>
            <option value="Balanced">Balanced</option>
            <option value="Comfort">Comfort</option>
            <option value="Luxury">Luxury</option>
          </select>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] px-3 py-2">
          <div>
            <p className="text-xs font-bold inline-flex items-center gap-1">
              <Shield className="w-3.5 h-3.5 text-[#167946]" /> Private Account
            </p>
            <p className="text-[10px] opacity-75">Approve followers before they see posts</p>
          </div>
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
            className="w-4 h-4 accent-[#0F5B44] cursor-pointer"
          />
        </div>
      </div>

      {/* Terms */}
      <label className="flex items-start gap-2 text-xs cursor-pointer">
        <input
          type="checkbox"
          checked={acceptedTerms}
          onChange={(e) => setAcceptedTerms(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-[#0F5B44]"
        />
        <span className="opacity-85">
          I accept the NIKDHARA Community Guidelines, Privacy Policy, and Terms of Service.
        </span>
      </label>

      <button
        type="submit"
        disabled={saving || usernameState.checking}
        className="w-full py-2.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
      >
        {saving ? 'Saving Profile...' : 'Save Traveller Profile'}
      </button>
    </form>
  );
};
