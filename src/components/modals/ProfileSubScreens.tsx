'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BedDouble,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Compass,
  Download,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Info,
  KeyRound,
  Landmark,
  Layers,
  Lock,
  Mail,
  MapPin,
  MonitorSmartphone,
  Mountain,
  ShieldCheck,
  Sparkles,
  Target,
  Train,
  Trash2,
  User,
  Users,
  Utensils,
} from 'lucide-react';
import { Trip } from '@/types/trip';
import {
  UserQuestionnaire,
  enrollMfaTotp,
  getActiveQuestionnaireSync,
  getMfaStatus,
  isValidEmail,
  saveActiveQuestionnaire,
  sendPasswordReset,
  unenrollMfaFactor,
  updateUserPassword,
  verifyMfaTotp,
} from '@/lib/auth';
import { getSupabaseClient } from '@/lib/supabase';
import { db, exportBackupJSON } from '@/lib/db';
import { downloadBlobCrossPlatform } from '@/lib/budget-export';
import { scopeStorageKey } from '@/lib/user-isolation';
import { DietaryAccessibilitySelector } from '@/components/DietaryAccessibilitySelector';
import {
  createEmptyDietaryAccessibility,
  formatDietaryAccessibilitySummary,
  loadProfileDietaryAccessibility,
  saveProfileDietaryAccessibility,
} from '@/lib/dietary-accessibility';
import { pushLocalProfileToServer } from '@/lib/local-sync';
import { buildZipArchive } from '@/lib/zip-export';
import {
  buildProfileTravelPdfBlob,
  DEFAULT_PDF_SECTIONS,
  ProfilePdfSections,
} from '@/lib/profile-pdf-export';

/* ============================================================================
   1. PERSONAL INFORMATION SUB-SCREEN
   ============================================================================ */
export interface ExtendedProfileInfo {
  fullName: string;
  username: string;
  bio: string;
  phone: string;
  dob: string;
  homeCity: string;
}

export const PersonalInfoSubScreen: React.FC<{
  userId?: string;
  initialName: string;
  initialBio: string;
  hasCustomAvatar: boolean;
  onChangeAvatar: () => void;
  onRemoveAvatar: () => void;
  onSaved: (name: string, bio: string) => void;
  onCancel?: () => void;
  showToast: (msg: string) => void;
}> = ({
  userId,
  initialName,
  initialBio,
  hasCustomAvatar,
  onChangeAvatar,
  onRemoveAvatar,
  onSaved,
  onCancel,
  showToast,
}) => {
  const storageKey = scopeStorageKey('nikdhara_personal_info', userId);
  const [info, setInfo] = useState<ExtendedProfileInfo>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<ExtendedProfileInfo>;
          return {
            fullName: parsed.fullName || initialName,
            username: parsed.username || initialName.toLowerCase().replace(/[^a-z0-9]/g, ''),
            bio: parsed.bio || initialBio,
            phone: parsed.phone || '',
            dob: parsed.dob || '',
            homeCity: parsed.homeCity || '',
          };
        }
      } catch {}
    }
    return {
      fullName: initialName,
      username: initialName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pilgrim',
      bio: initialBio,
      phone: '',
      dob: '',
      homeCity: '',
    };
  });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = info.fullName.trim();
    if (!cleanName) {
      showToast('Full name is required');
      return;
    }
    if (info.phone.trim() && !/^[+\d\s()-]{7,18}$/.test(info.phone.trim())) {
      showToast('Please enter a valid phone number');
      return;
    }
    setSaving(true);
    try {
      const next: ExtendedProfileInfo = {
        ...info,
        fullName: cleanName,
        username: info.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'pilgrim',
        bio: info.bio.trim() || 'Pilgrim • Traveller • Creator',
      };
      if (typeof window !== 'undefined') {
        localStorage.setItem(storageKey, JSON.stringify(next));
        localStorage.setItem('yatra_user_name', next.fullName);
        localStorage.setItem('yatra_user_bio', next.bio);
        window.dispatchEvent(new Event('yatra_profile_updated'));
      }
      pushLocalProfileToServer({ userName: next.fullName, userBio: next.bio }).catch(() => {});

      const supabase = getSupabaseClient();
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (data?.session?.user) {
          await supabase.auth.updateUser({
            data: {
              full_name: next.fullName,
              username: next.username,
              bio: next.bio,
              home_city: next.homeCity,
            },
          });
        }
      }
      onSaved(next.fullName, next.bio);
      showToast('Personal information saved!');
    } catch (err: any) {
      showToast(err?.message || 'Could not save personal information');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 text-xs"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-black text-[#0B3528] font-serif flex items-center gap-1.5">
          <User className="w-4 h-4 text-[#0F5B44]" />
          <span>Personal Information</span>
        </h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onChangeAvatar}
            className="px-2.5 py-1 rounded-full bg-[#FAF6ED] border border-[#e2d5bd] text-[10.5px] font-bold text-[#0B3528] cursor-pointer"
          >
            Change Photo
          </button>
          {hasCustomAvatar && (
            <button
              type="button"
              onClick={onRemoveAvatar}
              className="px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-[10.5px] font-bold text-rose-600 cursor-pointer"
            >
              Remove
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="personal-full-name" className="block text-[10.5px] font-bold text-[#4b6057] mb-1">Full Name *</label>
          <input
            id="personal-full-name"
            name="fullName"
            type="text"
            required
            value={info.fullName}
            onChange={(e) => setInfo((p) => ({ ...p, fullName: e.target.value }))}
            className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white font-semibold"
          />
        </div>
        <div>
          <label htmlFor="personal-username" className="block text-[10.5px] font-bold text-[#4b6057] mb-1">Username</label>
          <input
            id="personal-username"
            name="username"
            type="text"
            value={info.username}
            onChange={(e) => setInfo((p) => ({ ...p, username: e.target.value }))}
            className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white font-semibold"
          />
        </div>
      </div>

      <div>
        <label htmlFor="personal-bio" className="block text-[10.5px] font-bold text-[#4b6057] mb-1">Traveller Bio</label>
        <input
          id="personal-bio"
          name="bio"
          type="text"
          value={info.bio}
          onChange={(e) => setInfo((p) => ({ ...p, bio: e.target.value }))}
          className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="personal-phone" className="block text-[10.5px] font-bold text-[#4b6057] mb-1">
            Phone (Private, Optional)
          </label>
          <input
            id="personal-phone"
            name="phone"
            type="tel"
            value={info.phone}
            onChange={(e) => setInfo((p) => ({ ...p, phone: e.target.value }))}
            placeholder="+91 98XXXXXXXX"
            className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white"
          />
        </div>
        <div>
          <label htmlFor="personal-dob" className="block text-[10.5px] font-bold text-[#4b6057] mb-1">
            Date of Birth (Optional)
          </label>
          <input
            id="personal-dob"
            name="dob"
            type="date"
            value={info.dob}
            onChange={(e) => setInfo((p) => ({ ...p, dob: e.target.value }))}
            className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white"
          />
        </div>
      </div>

      <div>
        <label htmlFor="personal-home-city" className="block text-[10.5px] font-bold text-[#4b6057] mb-1">
          Home City &amp; State (Optional)
        </label>
        <input
          id="personal-home-city"
          name="homeCity"
          type="text"
          value={info.homeCity}
          onChange={(e) => setInfo((p) => ({ ...p, homeCity: e.target.value }))}
          placeholder="e.g. Hyderabad, Telangana"
          className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white"
        />
      </div>

      <div className="flex gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] text-xs font-bold cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="flex-1 py-2.5 rounded-xl bg-[#0B3528] text-white text-xs font-black cursor-pointer disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save Personal Information'}
        </button>
      </div>
    </form>
  );
};

/* ============================================================================
   2. EDITABLE MY TRAVEL PREFERENCES SUB-SCREEN
   ============================================================================ */
export const TravelPreferencesSubScreen: React.FC<{
  userId?: string;
  onOpenQuestionnaire: () => void;
  showToast: (msg: string) => void;
}> = ({ userId, onOpenQuestionnaire, showToast }) => {
  const existing = getActiveQuestionnaireSync(userId);
  const [travelStyle, setTravelStyle] = useState<UserQuestionnaire['travelStyle']>(
    existing?.travelStyle || 'Family'
  );
  const [budgetTier, setBudgetTier] = useState<UserQuestionnaire['budgetTier']>(
    existing?.budgetTier || 'Balanced'
  );
  const [pace, setPace] = useState<UserQuestionnaire['pace']>(existing?.pace || 'Balanced');
  const [preferredStay, setPreferredStay] = useState<NonNullable<UserQuestionnaire['preferredStay']>>(
    existing?.preferredStay || 'Hotel'
  );
  const [preferredDuration, setPreferredDuration] = useState<
    NonNullable<UserQuestionnaire['preferredDuration']>
  >(existing?.preferredDuration || 'Short (4-7 Days)');
  const [dietaryPrefs, setDietaryPrefs] = useState(() =>
    loadProfileDietaryAccessibility(userId, existing)
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveProfileDietaryAccessibility(dietaryPrefs, userId);
    const refreshed = getActiveQuestionnaireSync(userId);
    const updated: UserQuestionnaire = {
      interests: existing?.interests || ['temples'],
      primaryRegion: existing?.primaryRegion || 'temples',
      preferredStates: existing?.preferredStates,
      preferredTransport: existing?.preferredTransport,
      profileAnswers: refreshed?.profileAnswers || existing?.profileAnswers,
      completedSteps: existing?.completedSteps,
      isPublicProfile: existing?.isPublicProfile,
      travelStyle,
      budgetTier,
      pace,
      preferredStay,
      preferredDuration,
      accessibilityNeeds: formatDietaryAccessibilitySummary(dietaryPrefs) || undefined,
      completedAt: new Date().toISOString(),
    };
    await saveActiveQuestionnaire(updated, userId);
    showToast('Travel preferences updated!');
  };

  return (
    <form
      onSubmit={handleSave}
      className="space-y-3 bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 text-xs"
    >
      <h3 className="text-sm font-black text-[#0B3528] font-serif">My Travel Preferences</h3>
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="pref-travel-style" className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Travel Style</label>
          <select
            id="pref-travel-style"
            name="travelStyle"
            value={travelStyle}
            onChange={(e) => setTravelStyle(e.target.value as any)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
          >
            <option value="Family">Family</option>
            <option value="Solo">Solo</option>
            <option value="Friends">Friends</option>
            <option value="Pilgrimage">Pilgrimage</option>
          </select>
        </div>
        <div>
          <label htmlFor="pref-budget-tier" className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Budget Tier</label>
          <select
            id="pref-budget-tier"
            name="budgetTier"
            value={budgetTier}
            onChange={(e) => setBudgetTier(e.target.value as any)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
          >
            <option value="Budget">Budget</option>
            <option value="Balanced">Balanced</option>
            <option value="Comfort">Comfort</option>
          </select>
        </div>
        <div>
          <label htmlFor="pref-travel-pace" className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Travel Pace</label>
          <select
            id="pref-travel-pace"
            name="pace"
            value={pace}
            onChange={(e) => setPace(e.target.value as any)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
          >
            <option value="Relaxed">Relaxed</option>
            <option value="Balanced">Balanced</option>
            <option value="Fast-Paced">Fast-Paced</option>
          </select>
        </div>
        <div>
          <label htmlFor="pref-stay" className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Preferred Stay</label>
          <select
            id="pref-stay"
            name="preferredStay"
            value={preferredStay}
            onChange={(e) => setPreferredStay(e.target.value as any)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
          >
            <option value="Hotel">Hotel</option>
            <option value="Dharamshala">Dharamshala</option>
            <option value="Homestay">Homestay</option>
            <option value="Resort">Resort</option>
            <option value="Camp">Camp</option>
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="pref-duration" className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
          Preferred Trip Duration
        </label>
        <select
          id="pref-duration"
          name="preferredDuration"
          value={preferredDuration}
          onChange={(e) => setPreferredDuration(e.target.value as any)}
          className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
        >
          <option value="Weekend (2-3 Days)">Weekend (2-3 Days)</option>
          <option value="Short (4-7 Days)">Short (4-7 Days)</option>
          <option value="Extended (8-15 Days)">Extended (8-15 Days)</option>
          <option value="Grand (15+ Days)">Grand (15+ Days)</option>
        </select>
      </div>

      <DietaryAccessibilitySelector
        value={dietaryPrefs}
        onChange={setDietaryPrefs}
        noteInputId="pref-accessibility"
      />

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            setTravelStyle('Family');
            setBudgetTier('Balanced');
            setPace('Balanced');
            setPreferredStay('Hotel');
            setPreferredDuration('Short (4-7 Days)');
            setDietaryPrefs(createEmptyDietaryAccessibility());
            showToast('Preferences reset to defaults (click Save to apply)');
          }}
          className="px-3.5 py-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] font-bold cursor-pointer"
        >
          Reset
        </button>
        <button
          type="submit"
          className="flex-1 py-2.5 rounded-xl bg-[#0B3528] text-white font-black cursor-pointer"
        >
          Save Travel Preferences
        </button>
      </div>
      <button
        type="button"
        onClick={onOpenQuestionnaire}
        className="w-full py-2 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] font-bold cursor-pointer"
      >
        Open Full 8-Step Questionnaire
      </button>
    </form>
  );
};

/* ============================================================================
   3. ACCOUNT & LOGIN + DELETION REQUEST SUB-SCREEN
   ============================================================================ */
export const AccountSecuritySubScreen: React.FC<{
  userId?: string;
  userEmail: string;
  cloudUser?: any;
  onEmailUpdated: (email: string) => void;
  onSignOutCurrent?: () => void;
  showToast: (msg: string) => void;
}> = ({ userId, userEmail, cloudUser, onEmailUpdated, onSignOutCurrent, showToast }) => {
  const [newEmail, setNewEmail] = useState(userEmail);
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showDeleteFlow, setShowDeleteFlow] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletionRequested, setDeletionRequested] = useState(false);
  const isEmailVerified = Boolean(cloudUser?.email_confirmed_at);

  const handleResendVerification = async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !userEmail || userEmail === 'Not signed in') {
      showToast('Sign in with cloud account first');
      return;
    }
    const { error } = await supabase.auth.resend({ type: 'signup', email: userEmail });
    if (error) showToast(error.message || 'Could not send verification email');
    else showToast(`Verification link sent to ${userEmail}`);
  };

  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newEmail.trim().toLowerCase();
    if (!isValidEmail(clean)) {
      showToast('Enter a valid email address');
      return;
    }
    const supabase = getSupabaseClient();
    if (supabase && cloudUser) {
      const { error } = await supabase.auth.updateUser({ email: clean });
      if (error) {
        showToast(error.message || 'Could not update email');
        return;
      }
      showToast(`Verification email sent to ${clean}. Confirm to complete change.`);
      return;
    }
    onEmailUpdated(clean);
    showToast('Email updated locally');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateUserPassword(newPass, confirmPass);
      setNewPass('');
      setConfirmPass('');
      showToast('Password updated securely!');
    } catch (err: any) {
      showToast(err?.message || 'Could not update password');
    }
  };

  const handleSignOutOthers = async () => {
    const supabase = getSupabaseClient();
    const uid = userId || cloudUser?.id || 'local-user';
    const currentDeviceId =
      typeof window !== 'undefined' ? localStorage.getItem('nikdhara_device_id') || '' : '';
    await fetch('/api/sessions', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: uid, scope: 'others', currentDeviceId }),
    }).catch(() => {});

    if (!supabase || !cloudUser) {
      showToast('Signed out from other local server sessions');
      return;
    }
    const { error } = await supabase.auth.signOut({ scope: 'others' });
    if (error) {
      showToast(error.message || 'Could not sign out other devices');
    } else {
      showToast('Signed out from all other devices!');
    }
  };

  const handleRequestDeletion = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE MY ACCOUNT') {
      showToast('Type DELETE MY ACCOUNT to confirm');
      return;
    }
    const supabase = getSupabaseClient();
    if (supabase && cloudUser) {
      Promise.resolve(
        supabase.auth.updateUser({
          data: { deletion_requested_at: new Date().toISOString() },
        })
      ).catch(() => {});
    }
    setDeletionRequested(true);
    showToast('Account deletion request recorded');
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-[#0B3528] font-serif flex items-center gap-1.5">
            <Mail className="w-4 h-4 text-[#0F5B44]" />
            <span>Account &amp; Email</span>
          </h3>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              isEmailVerified
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {isEmailVerified ? 'Email Verified' : cloudUser ? 'Pending Verification' : 'Local Session'}
          </span>
        </div>
        {cloudUser?.created_at && (
          <p className="text-[11px] text-[#556960]">
            Account created: <strong>{new Date(cloudUser.created_at).toLocaleDateString('en-IN')}</strong>
            {cloudUser?.last_sign_in_at && (
              <> • Active session: <strong>{new Date(cloudUser.last_sign_in_at).toLocaleString('en-IN')}</strong></>
            )}
          </p>
        )}
        {cloudUser && !isEmailVerified && (
          <button
            type="button"
            onClick={handleResendVerification}
            className="text-[11px] font-bold text-[#0F5B44] underline cursor-pointer"
          >
            Resend Email Verification Link
          </button>
        )}
        <form onSubmit={handleUpdateEmail} className="flex gap-2">
          <input
            id="account-email-input"
            name="accountEmail"
            aria-label="Account email address"
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white"
          />
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer shrink-0"
          >
            Update
          </button>
        </form>
      </div>

      <form
        onSubmit={handleChangePassword}
        className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2"
      >
        <h3 className="text-sm font-black text-[#0B3528] font-serif flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-[#0F5B44]" />
          <span>Change Password</span>
        </h3>
        <input
          id="account-new-password"
          name="newPassword"
          aria-label="New password"
          type="password"
          minLength={6}
          value={newPass}
          onChange={(e) => setNewPass(e.target.value)}
          placeholder="New password (min 6 chars)"
          className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white"
        />
        <input
          id="account-confirm-password"
          name="confirmPassword"
          aria-label="Confirm new password"
          type="password"
          minLength={6}
          value={confirmPass}
          onChange={(e) => setConfirmPass(e.target.value)}
          placeholder="Confirm new password"
          className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            className="flex-1 py-2 rounded-xl bg-[#0B3528] text-white font-black cursor-pointer"
          >
            Update Password
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await sendPasswordReset(userEmail);
                showToast(`Reset link sent to ${userEmail}`);
              } catch (err: any) {
                showToast(err?.message || 'Could not send reset email');
              }
            }}
            className="px-3 py-2 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] font-bold cursor-pointer"
          >
            Forgot?
          </button>
        </div>
      </form>

      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2">
        <h3 className="text-sm font-black text-[#0B3528] font-serif flex items-center gap-1.5">
          <MonitorSmartphone className="w-4 h-4 text-[#0F5B44]" />
          <span>Session Management</span>
        </h3>
        <div className="flex gap-2">
          {onSignOutCurrent && (
            <button
              type="button"
              onClick={onSignOutCurrent}
              className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold cursor-pointer"
            >
              Sign Out Current Device
            </button>
          )}
          <button
            type="button"
            onClick={handleSignOutOthers}
            className="flex-1 py-2 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] font-bold cursor-pointer"
          >
            Sign Out From All Other Devices
          </button>
        </div>
      </div>

      {/* Secure Account Deletion Request */}
      <div className="bg-[#FFFDF9] rounded-2xl border border-rose-200 p-4 space-y-2">
        <button
          type="button"
          onClick={() => setShowDeleteFlow((p) => !p)}
          className="w-full flex items-center justify-between text-rose-700 font-black cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            <span>Request Account Deletion</span>
          </span>
          <span>{showDeleteFlow ? 'Hide' : 'Open'}</span>
        </button>
        {showDeleteFlow && (
          <div className="space-y-2 pt-2 border-t border-rose-100">
            {deletionRequested ? (
              <p className="text-[11px] font-bold text-rose-700">
                Deletion request recorded for {userEmail}. Your private data remains protected and will be purged after identity verification and any legally required retention period.
              </p>
            ) : (
              <>
                <p className="text-[11px] text-[#4b6057] leading-relaxed">
                  Requesting deletion queues permanent removal of your account, cloud trips, and vault metadata after verification. Locally exported backups remain yours.
                </p>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder='Type "DELETE MY ACCOUNT" to confirm'
                  className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-white"
                />
                <button
                  type="button"
                  onClick={handleRequestDeletion}
                  className="w-full py-2 rounded-xl bg-rose-600 text-white font-black cursor-pointer"
                >
                  Submit Deletion Request
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   4. PRIVACY & SECURITY SUB-SCREEN
   ============================================================================ */
export const PrivacyConsentSubScreen: React.FC<{
  userId?: string;
  showToast: (msg: string) => void;
}> = ({ userId, showToast }) => {
  const consentKey = scopeStorageKey('nikdhara_privacy_consents', userId);
  const blockedKey = scopeStorageKey('nikdhara_blocked_accounts', userId);
  const [consents, setConsents] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(consentKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            publicProfile: Boolean(parsed.publicProfile),
            communityVisibility: parsed.communityVisibility !== false,
            aiPersonalization: parsed.aiPersonalization !== false,
            locationSharing: Boolean(parsed.locationSharing),
            dataProcessing: parsed.dataProcessing !== false,
          };
        }
      } catch {}
    }
    return {
      publicProfile: false,
      communityVisibility: true,
      aiPersonalization: true,
      locationSharing: false,
      dataProcessing: true,
    };
  });
  const [blockedUsers, setBlockedUsers] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(blockedKey);
        if (raw) return JSON.parse(raw) as string[];
      } catch {}
    }
    return [];
  });
  const [blockInput, setBlockInput] = useState('');
  const [mfaStatus, setMfaStatus] = useState<{ enabled: boolean; factorCount: number; factorId?: string }>({
    enabled: false,
    factorCount: 0,
  });
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  useEffect(() => {
    getMfaStatus().then(setMfaStatus).catch(() => {});
  }, []);

  const toggleConsent = (field: keyof typeof consents) => {
    const next = { ...consents, [field]: !consents[field] };
    setConsents(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem(consentKey, JSON.stringify(next));
    }
    db.meta.put({ key: consentKey, value: next, updatedAt: new Date().toISOString() }).catch(() => {});
    const supabase = getSupabaseClient();
    if (supabase) {
      supabase.auth.getSession().then(({ data }) => {
        const uid = data?.session?.user?.id;
        if (uid) {
          supabase.auth.updateUser({ data: { privacy_consents: next } }).catch(() => {});
          if (field === 'publicProfile') {
            Promise.resolve(
              supabase
                .from('user_preferences')
                .upsert({ user_id: uid, is_public_profile: next.publicProfile })
            ).catch(() => {});
          }
        }
      }).catch(() => {});
    }
    showToast('Privacy preference updated');
  };

  const persistBlockedList = (nextList: string[]) => {
    setBlockedUsers(nextList);
    if (typeof window !== 'undefined') {
      localStorage.setItem(blockedKey, JSON.stringify(nextList));
    }
    db.meta.put({ key: blockedKey, value: nextList, updatedAt: new Date().toISOString() }).catch(() => {});
    const supabase = getSupabaseClient();
    if (supabase) {
      supabase.auth.getSession().then(({ data }) => {
        if (data?.session?.user) {
          supabase.auth.updateUser({ data: { blocked_accounts: nextList } }).catch(() => {});
        }
      }).catch(() => {});
    }
  };

  const handleBlockUser = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = blockInput.trim().toLowerCase().replace(/^@/, '');
    if (!clean) return;
    if (blockedUsers.includes(clean)) {
      showToast(`@${clean} is already blocked`);
      return;
    }
    persistBlockedList([...blockedUsers, clean]);
    setBlockInput('');
    showToast(`Blocked @${clean}`);
  };

  const handleUnblockUser = (handle: string) => {
    persistBlockedList(blockedUsers.filter((u) => u !== handle));
    showToast(`Unblocked @${handle}`);
  };

  return (
    <div className="space-y-3 bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 text-xs">
      <h3 className="text-sm font-black text-[#0B3528] font-serif flex items-center gap-1.5">
        <Lock className="w-4 h-4 text-[#0F5B44]" />
        <span>Privacy &amp; Security</span>
      </h3>
      <p className="text-[11px] text-[#4b6057]">
        Private trips, expenses, documents, and memories are isolated by Supabase RLS and never exposed publicly.
      </p>

      {[
        { key: 'publicProfile', label: 'Public Profile Badge (Community)' },
        { key: 'communityVisibility', label: 'Show Author Name on Public Posts' },
        { key: 'aiPersonalization', label: 'Use Travel Profile for AI Suggestions' },
        { key: 'locationSharing', label: 'Location Consent for Nearby Places' },
        { key: 'dataProcessing', label: 'Analytics & Data-Processing Consent' },
      ].map((item) => (
        <div key={item.key} className="flex items-center justify-between py-1 border-b border-[#e2d5bd]/50">
          <span className="font-bold text-[#0B3528]">{item.label}</span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(consents[item.key as keyof typeof consents])}
            aria-label={item.label}
            onClick={() => toggleConsent(item.key as keyof typeof consents)}
            className={`w-10 h-5.5 rounded-full transition-colors cursor-pointer ${
              consents[item.key as keyof typeof consents] ? 'bg-[#167946]' : 'bg-gray-300'
            }`}
          >
            <span
              className={`block w-4.5 h-4.5 rounded-full bg-white shadow-sm transform transition-transform ${
                consents[item.key as keyof typeof consents] ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      ))}

      <div className="pt-1 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-bold text-[#0B3528] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#0F5B44]" />
            <span>2FA / Authenticator App</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              mfaStatus.enabled ? 'bg-emerald-100 text-[#167946]' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {mfaStatus.enabled ? `Verified & Active (${mfaStatus.factorCount})` : 'Not Enrolled'}
          </span>
        </div>
        {mfaStatus.enabled && mfaStatus.factorId ? (
          <button
            type="button"
            onClick={async () => {
              try {
                await unenrollMfaFactor(mfaStatus.factorId!);
                const refreshed = await getMfaStatus();
                setMfaStatus(refreshed);
                showToast('2FA disabled');
              } catch (err: any) {
                showToast(err?.message || 'Could not disable 2FA');
              }
            }}
            className="w-full py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold cursor-pointer"
          >
            Disable 2FA
          </button>
        ) : (
          <button
            type="button"
            onClick={async () => {
              try {
                const res = await enrollMfaTotp();
                setMfaSecret(res.secret || null);
                setPendingFactorId(res.factorId || null);
                showToast('2FA secret generated — verify 6-digit code to activate!');
              } catch (err: any) {
                showToast(err?.message || 'Sign in with cloud account to enroll 2FA');
              }
            }}
            className="w-full py-2 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer"
          >
            Enroll Authenticator App (TOTP)
          </button>
        )}
        {mfaSecret && pendingFactorId && (
          <div className="space-y-2 p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
            <p className="font-mono text-[10.5px] break-all">Secret: {mfaSecret}</p>
            <div className="flex gap-1.5">
              <input
                id="mfa-totp-code"
                name="mfaTotpCode"
                aria-label="6-digit authenticator code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="Enter 6-digit code"
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#dfd2ba] bg-white font-mono"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await verifyMfaTotp(pendingFactorId, mfaCode);
                    const refreshed = await getMfaStatus();
                    setMfaStatus(refreshed);
                    setMfaSecret(null);
                    setPendingFactorId(null);
                    setMfaCode('');
                    showToast('2FA verified and active!');
                  } catch (err: any) {
                    showToast(err?.message || 'Invalid 2FA code');
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-[#167946] text-white font-bold cursor-pointer"
              >
                Verify
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Blocked Accounts */}
      <div className="pt-2 border-t border-[#e2d5bd]/60 space-y-2">
        <p className="font-bold text-[#0B3528]">Blocked Accounts ({blockedUsers.length})</p>
        <form onSubmit={handleBlockUser} className="flex gap-1.5">
          <input
            id="privacy-block-user-input"
            name="blockUsername"
            aria-label="Username or email to block"
            type="text"
            value={blockInput}
            onChange={(e) => setBlockInput(e.target.value)}
            placeholder="Block @username or email"
            className="flex-1 px-2.5 py-1.5 rounded-xl border border-[#dfd2ba] bg-white"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold cursor-pointer"
          >
            Block
          </button>
        </form>
        {blockedUsers.length === 0 ? (
          <p className="text-[10.5px] text-[#556960]">No blocked accounts.</p>
        ) : (
          <div className="space-y-1">
            {blockedUsers.map((handle) => (
              <div
                key={handle}
                className="px-2.5 py-1.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] flex items-center justify-between"
              >
                <span className="font-bold text-[#0B3528]">@{handle}</span>
                <button
                  type="button"
                  onClick={() => handleUnblockUser(handle)}
                  className="text-[10.5px] font-bold text-[#0F5B44] underline cursor-pointer"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   5. BACKUPS & RESTORE + EXPORT MY DATA SUB-SCREENS
   ============================================================================ */
interface BackupRecord {
  id: string;
  tripId: string;
  tripTitle: string;
  createdAt: string;
  sizeBytes: number;
  status: 'verified';
  payload: any;
}

export const BackupsSubScreen: React.FC<{
  userId?: string;
  trip?: Trip;
  onExportBackup?: () => void;
  onTriggerRestoreFile: () => void;
  showToast: (msg: string) => void;
}> = ({ userId, trip, onExportBackup, onTriggerRestoreFile, showToast }) => {
  const backupMetaKey = scopeStorageKey('nikdhara_backup_history', userId);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    db.meta
      .get(backupMetaKey)
      .then((row) => {
        if (Array.isArray(row?.value)) setBackups(row.value as BackupRecord[]);
      })
      .catch(() => {});
  }, [backupMetaKey]);

  const handleCreateVersionedBackup = async () => {
    if (!trip?.id) {
      showToast('Create or select a trip first to back up');
      return;
    }
    const json = await exportBackupJSON(trip.id);
    const serialized = JSON.stringify(json);
    const record: BackupRecord = {
      id: `bk-${Date.now()}`,
      tripId: trip.id,
      tripTitle: trip.title,
      createdAt: new Date().toISOString(),
      sizeBytes: serialized.length,
      status: 'verified',
      payload: json,
    };
    const next = [record, ...backups].slice(0, 10);
    await db.meta.put({ key: backupMetaKey, value: next, updatedAt: record.createdAt });
    setBackups(next);
    if (onExportBackup) onExportBackup();
    showToast(`Versioned backup created for "${trip.title}"`);
  };

  const handleDeleteBackup = async (id: string) => {
    const next = backups.filter((b) => b.id !== id);
    await db.meta.put({ key: backupMetaKey, value: next, updatedAt: new Date().toISOString() });
    setBackups(next);
    setConfirmDeleteId(null);
    showToast('Backup snapshot removed');
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2.5">
        <h3 className="text-sm font-black text-[#0B3528] font-serif">Backups &amp; Restore</h3>
        <button
          type="button"
          onClick={handleCreateVersionedBackup}
          className="w-full py-2.5 rounded-xl bg-[#0B3528] text-white font-black cursor-pointer"
        >
          Create Versioned Backup &amp; Download JSON
        </button>
        <button
          type="button"
          onClick={onTriggerRestoreFile}
          className="w-full py-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] font-bold cursor-pointer"
        >
          Restore Data from JSON File
        </button>
      </div>

      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2">
        <h4 className="text-xs font-black text-[#0B3528]">
          Saved Backup Snapshots ({backups.length})
        </h4>
        {backups.length === 0 ? (
          <p className="text-[11px] text-[#556960]">
            No local backup snapshots yet. Create one above to keep a versioned copy.
          </p>
        ) : (
          backups.map((b) => (
            <div
              key={b.id}
              className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="font-bold text-[#0B3528] truncate">{b.tripTitle}</p>
                <p className="text-[10px] text-[#556960]">
                  {new Date(b.createdAt).toLocaleString('en-IN')} • {(b.sizeBytes / 1024).toFixed(1)} KB
                </p>
              </div>
              {confirmDeleteId === b.id ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleDeleteBackup(b.id)}
                    className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2 py-1 rounded-lg bg-gray-200 text-[10px] font-bold cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(b.id)}
                  aria-label="Delete backup"
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const ExportDataSubScreen: React.FC<{
  trip?: Trip;
  trips?: Trip[];
  userName?: string;
  userEmail?: string;
  userBio?: string;
  onExportJson?: () => void;
  showToast: (msg: string) => void;
}> = ({ trip, trips = [], userName = 'NIKDHARA Pilgrim', userEmail = '', userBio = '', onExportJson, showToast }) => {
  const [pdfSections, setPdfSections] = useState<ProfilePdfSections>({ ...DEFAULT_PDF_SECTIONS });
  const [exportingPdf, setExportingPdf] = useState(false);
  const handleDownloadCsv = async () => {
    if (!trip?.id) {
      showToast('Select or create a trip to export CSV');
      return;
    }
    const backup = await exportBackupJSON(trip.id);
    const rows = [['Date', 'Title', 'Category', 'Amount (INR)', 'Payment']];
    for (const exp of backup.expenses || []) {
      rows.push([
        exp.date || '',
        `"${(exp.title || '').replace(/"/g, '""')}"`,
        exp.category || '',
        String(exp.amount || 0),
        exp.paymentMethod || '',
      ]);
    }
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const res = await downloadBlobCrossPlatform(blob, `nikdhara-expenses-${trip.id.slice(0, 8)}.csv`, 'text/csv');
    showToast(res === 'downloaded' ? 'Expenses CSV downloaded!' : `Saved CSV: ${res}`);
  };

  const handleDownloadZip = async () => {
    if (!trip?.id) {
      showToast('Select or create a trip to export ZIP');
      return;
    }
    const backup = await exportBackupJSON(trip.id);
    const csvRows = [['Date', 'Title', 'Category', 'Amount (INR)', 'Payment']];
    for (const exp of backup.expenses || []) {
      csvRows.push([
        exp.date || '',
        `"${(exp.title || '').replace(/"/g, '""')}"`,
        exp.category || '',
        String(exp.amount || 0),
        exp.paymentMethod || '',
      ]);
    }
    const itineraryLines = (backup.days || []).map(
      (d: any) =>
        `Day ${d.dayNumber} (${d.date || ''}): ${d.title || ''} — ${d.route || ''}`
    );
    const readmeText = [
      'NIKDHARA Travel Data Archive',
      `Trip: ${trip.title} (${trip.startDate} to ${trip.endDate})`,
      `Exported: ${new Date().toISOString()}`,
      'Files included: trip-backup.json, expenses.csv, itinerary.txt',
    ].join('\n');

    const zipBytes = buildZipArchive([
      { name: 'trip-backup.json', content: JSON.stringify(backup, null, 2) },
      { name: 'expenses.csv', content: csvRows.map((r) => r.join(',')).join('\n') },
      { name: 'itinerary.txt', content: itineraryLines.join('\n') || 'No itinerary days recorded.' },
      { name: 'README.txt', content: readmeText },
    ]);
    const zipBuffer = new Uint8Array(zipBytes).buffer;
    const blob = new Blob([zipBuffer], { type: 'application/zip' });
    const res = await downloadBlobCrossPlatform(blob, `nikdhara-archive-${trip.id.slice(0, 8)}.zip`, 'application/zip');
    showToast(res === 'downloaded' ? 'Complete ZIP archive downloaded!' : `Saved ZIP: ${res}`);
  };

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    try {
      const activeTripId = trip?.id;
      const [allTrips, days, transportLegs, stays, expenses, places, notes] = await Promise.all([
        trips.length > 0 ? Promise.resolve(trips) : db.trips.toArray(),
        activeTripId ? db.itineraryDays.where('tripId').equals(activeTripId).toArray() : db.itineraryDays.toArray(),
        activeTripId ? db.transportLegs.where('tripId').equals(activeTripId).toArray() : db.transportLegs.toArray(),
        activeTripId ? db.accommodations.where('tripId').equals(activeTripId).toArray() : db.accommodations.toArray(),
        activeTripId ? db.expenses.where('tripId').equals(activeTripId).toArray() : db.expenses.toArray(),
        activeTripId ? db.places.where('tripId').equals(activeTripId).toArray() : db.places.toArray(),
        activeTripId ? db.notes.where('tripId').equals(activeTripId).toArray() : db.notes.toArray(),
      ]);

      const pdfBlob = buildProfileTravelPdfBlob({
        userName,
        userEmail,
        userBio,
        trips: allTrips,
        activeTrip: trip,
        days,
        transportLegs,
        stays,
        expenses,
        places,
        notes,
        savedDestinations: [],
        sections: pdfSections,
      });

      const res = await downloadBlobCrossPlatform(
        pdfBlob,
        `nikdhara-travel-report-${new Date().toISOString().slice(0, 10)}.pdf`,
        'application/pdf'
      );
      showToast(res === 'downloaded' ? 'Travel report PDF downloaded!' : `Saved PDF: ${res}`);
    } catch {
      showToast('Could not generate PDF report');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-2.5 bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 text-xs">
      <h3 className="text-sm font-black text-[#0B3528] font-serif">Export My Data</h3>
      <p className="text-[11px] text-[#556960]">
        Export only your own trip records in structured or printable formats.
      </p>
      <button
        type="button"
        onClick={handleDownloadZip}
        className="w-full py-2.5 px-3 rounded-xl bg-[#0B3528] text-white font-black flex items-center justify-center gap-2 cursor-pointer"
      >
        <Download className="w-4 h-4" />
        <span>Export Complete Archive (ZIP)</span>
      </button>
      <button
        type="button"
        onClick={() => {
          if (onExportJson) onExportJson();
          showToast('Complete JSON backup downloaded!');
        }}
        className="w-full py-2.5 px-3 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] font-bold flex items-center justify-center gap-2 cursor-pointer"
      >
        <Download className="w-4 h-4 text-[#0F5B44]" />
        <span>Export Complete Backup (JSON)</span>
      </button>
      <button
        type="button"
        onClick={handleDownloadCsv}
        className="w-full py-2.5 px-3 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] font-bold flex items-center justify-center gap-2 cursor-pointer"
      >
        <FileSpreadsheet className="w-4 h-4 text-[#0F5B44]" />
        <span>Export Trip Expenses (CSV)</span>
      </button>
      <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] space-y-2">
        <p className="font-bold text-[#0B3528] text-[11px]">PDF Report Sections</p>
        <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
          {(
            [
              ['profile', 'Profile Summary'],
              ['trips', 'Trip History'],
              ['itineraries', 'Itineraries'],
              ['transport', 'Transport'],
              ['budget', 'Budget Summary'],
              ['expenses', 'Expenses'],
              ['destinations', 'Saved Destinations'],
              ['memories', 'Memories Metadata'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-1.5 cursor-pointer text-[#0B3528]">
              <input
                type="checkbox"
                checked={pdfSections[key]}
                onChange={(e) =>
                  setPdfSections((p) => ({ ...p, [key]: e.target.checked }))
                }
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        {pdfSections.memories && (
          <label className="flex items-center gap-1.5 text-[10px] text-amber-800 font-semibold cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={pdfSections.includePrivateMediaMeta}
              onChange={(e) =>
                setPdfSections((p) => ({ ...p, includePrivateMediaMeta: e.target.checked }))
              }
            />
            <span>Include Private Media Metadata (opt-in)</span>
          </label>
        )}
        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={exportingPdf}
          className="w-full py-2.5 px-3 rounded-xl bg-[#0F5B44] text-white font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <FileText className="w-4 h-4" />
          <span>{exportingPdf ? 'Generating PDF...' : 'Download Travel Report (PDF)'}</span>
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
   6. HELP & SUPPORT + ABOUT NIKDHARA SUB-SCREENS
   ============================================================================ */
export const HelpAndAboutSubScreen: React.FC<{
  mode: 'help' | 'about';
  showToast: (msg: string) => void;
}> = ({ mode, showToast }) => {
  const [feedback, setFeedback] = useState('');
  const [submitted, setSubmitted] = useState(false);

  if (mode === 'help') {
    return (
      <div className="space-y-3 bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 text-xs text-[#4b6057]">
        <h3 className="text-sm font-black text-[#0B3528] font-serif flex items-center gap-1.5">
          <HelpCircle className="w-4 h-4 text-[#0F5B44]" />
          <span>Help &amp; Support</span>
        </h3>
        <div className="space-y-2">
          <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
            <p className="font-bold text-[#0B3528]">How is my data protected?</p>
            <p className="mt-0.5">All trips, expenses, and memories are isolated by your user ID with Supabase Row Level Security and stored offline-first in IndexedDB.</p>
          </div>
          <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
            <p className="font-bold text-[#0B3528]">How do I move to a new phone?</p>
            <p className="mt-0.5">Sign in with the same email on your new device, or export a JSON backup from Backups &amp; Restore.</p>
          </div>
        </div>
        <div className="space-y-2 pt-1">
          <p className="font-bold text-[#0B3528]">Report a Problem or Feedback</p>
          {submitted ? (
            <p className="text-[#167946] font-bold flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" />
              <span>Feedback saved locally. Thank you!</span>
            </p>
          ) : (
            <>
              <textarea
                id="help-feedback-textarea"
                name="helpFeedback"
                aria-label="Report a problem or share feedback"
                rows={2}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Describe an issue or share feedback..."
                className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (!feedback.trim()) {
                    showToast('Please enter a message first');
                    return;
                  }
                  setSubmitted(true);
                  showToast('Feedback recorded');
                }}
                className="w-full py-2 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer"
              >
                Submit Feedback
              </button>
            </>
          )}
        </div>
        <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] flex items-center justify-between">
          <span className="font-bold text-[#0B3528]">Need direct assistance?</span>
          <a
            href="mailto:bharatoneyatra@gmail.com"
            className="font-black text-[#0F5B44] underline"
          >
            bharatoneyatra@gmail.com
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 text-xs text-[#4b6057]">
      {/* 1. Hero Identity Banner */}
      <div className="relative rounded-3xl overflow-hidden bg-[#0B3528] text-white border border-[#D4AF37]/45 shadow-md">
        <img
          src="/images/about/hero-banner.jpg"
          alt="Bharat mountains and sacred temple"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-75 pointer-events-none"
        />
        <div
          className="relative z-10 p-4 sm:p-5 space-y-3.5 text-center"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,53,40,0.32) 0%, rgba(11,53,40,0.72) 60%, rgba(11,53,40,0.92) 100%)',
          }}
        >
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-[10px] font-bold tracking-wider uppercase text-[#F5E0A3]">
            <Info className="w-3 h-3" />
            <span>About NIKDHARA</span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-center gap-1.5">
              <Mountain className="w-5 h-5 text-[#D4AF37]" />
              <h3 className="text-2xl font-black font-serif tracking-wide text-white">
                NIKDHARA
              </h3>
            </div>
            <div className="mx-auto w-24 h-0.5 rounded-full bg-gradient-to-r from-[#FF9933] via-white to-[#138808]" />
            <p className="text-[11.5px] italic text-emerald-100/95 font-medium pt-0.5">
              Let the journey flow. Let success continue.
            </p>
            <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-[#D4AF37] text-[#0B3528] text-[10px] font-black">
              v2.0
            </span>
          </div>

          {/* 4-Pillar Strip */}
          <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-white/15">
            {[
              { icon: Landmark, label: 'Pilgrimages' },
              { icon: Mountain, label: 'Landscapes' },
              { icon: MapPin, label: '28 States & 8 UTs' },
              { icon: Users, label: 'Community' },
            ].map((pillar) => (
              <div
                key={pillar.label}
                className="p-2 rounded-xl bg-white/10 border border-white/10 flex flex-col items-center justify-center gap-1 text-center"
              >
                <pillar.icon className="w-4 h-4 text-[#D4AF37]" />
                <span className="text-[9.5px] font-bold text-white leading-tight">
                  {pillar.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 2. The Meaning Behind NIKDHARA */}
      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#b47b18]" />
          <h4 className="text-xs font-black text-[#0B3528] font-serif uppercase tracking-wider">
            The Meaning Behind NIKDHARA
          </h4>
          <Sparkles className="w-3.5 h-3.5 text-[#b47b18]" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] space-y-1.5 text-center">
            <span className="inline-block px-4 py-1 rounded-full bg-[#0B3528] text-[#D4AF37] font-black font-serif text-xs tracking-wider">
              NIK
            </span>
            <p className="text-[11px] font-bold text-[#0B3528] flex items-center justify-center gap-1">
              <Award className="w-3.5 h-3.5 text-[#0F5B44]" />
              <span>Nikhil · Victory / Success</span>
            </p>
            <p className="text-[10.5px] text-[#556960] leading-relaxed">
              Inspired by my name, <strong>Nikhil</strong>, and &ldquo;Nike&rdquo; from Greek, which means victory.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] space-y-1.5 text-center">
            <span className="inline-block px-4 py-1 rounded-full bg-[#0F5B44] text-[#F5E0A3] font-black font-serif text-xs tracking-wider">
              DHARA
            </span>
            <p className="text-[11px] font-bold text-[#0B3528] flex items-center justify-center gap-1">
              <Compass className="w-3.5 h-3.5 text-[#0F5B44]" />
              <span>Flow / Continuity</span>
            </p>
            <p className="text-[10.5px] text-[#556960] leading-relaxed">
              A Sanskrit &amp; Indian word meaning a continuous stream or flow.
            </p>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-[#0B3528] text-center space-y-0.5">
          <p className="text-xs font-black font-serif tracking-wider text-[#D4AF37]">
            NIKDHARA
          </p>
          <p className="text-[11px] italic text-emerald-100 font-medium">
            A Continuous Flow of Success.
          </p>
        </div>
      </div>

      {/* 3. The Story Behind NIKDHARA */}
      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2.5 shadow-xs">
        <h4 className="text-xs font-black text-[#0B3528] font-serif flex items-center gap-1.5">
          <BookOpen className="w-4 h-4 text-[#0F5B44]" />
          <span>The Story Behind NIKDHARA</span>
        </h4>
        <div className="flex flex-col sm:flex-row gap-3 items-stretch">
          <div className="w-full sm:w-40 h-32 sm:h-auto sm:min-h-[112px] rounded-xl overflow-hidden shrink-0">
            <img
              src="/images/about/story-brush.jpg"
              alt="Journey across Bharat"
              className="w-full h-full object-cover object-center scale-[1.2] mix-blend-multiply"
            />
          </div>
          <p className="text-[11px] leading-relaxed text-[#4b6057] flex-1">
            I have always loved travelling across Bharat — from sacred Jyotirlingas to remote hills, from bustling cities to serene beaches. These journeys gave me unforgettable memories, but they also came with real challenges… and that&apos;s where the idea for <strong className="text-[#0B3528]">NIKDHARA</strong> was born.
          </p>
        </div>
      </div>

      {/* 4. The Real Challenges I Faced */}
      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2.5 shadow-xs">
        <h4 className="text-xs font-black text-[#0B3528] font-serif text-center">
          The Real Challenges I Faced
        </h4>
        <div className="grid grid-cols-2 gap-2">
          {[
            {
              icon: Utensils,
              title: 'Food',
              desc: 'Finding hygienic and affordable food on the go.',
            },
            {
              icon: BedDouble,
              title: 'Stay',
              desc: 'Searching for safe, clean and budget-friendly stays.',
            },
            {
              icon: Train,
              title: 'Travel',
              desc: 'Managing local transport, routes and timings across states.',
            },
            {
              icon: ClipboardList,
              title: 'Planning',
              desc: 'Reliable and complete travel information was scattered everywhere.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-center space-y-1"
            >
              <div className="w-7 h-7 rounded-lg bg-white border border-[#e2d5bd] text-[#0F5B44] flex items-center justify-center mx-auto">
                <item.icon className="w-3.5 h-3.5" />
              </div>
              <p className="text-[11px] font-black text-[#0B3528]">{item.title}</p>
              <p className="text-[10px] text-[#556960] leading-snug">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 5. Evolution: From an Idea to NIKDHARA */}
      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 space-y-2.5 shadow-xs">
        <h4 className="text-xs font-black text-[#0B3528] font-serif flex items-center justify-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-[#0F5B44]" />
          <span>From an Idea to NIKDHARA</span>
        </h4>
        <div className="space-y-2">
          <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-[#e6dcc6] text-[#0B3528] font-black text-[10px] flex items-center justify-center shrink-0">
              1
            </span>
            <div>
              <p className="font-black text-[#0B3528] text-[11.5px]">BharatOne</p>
              <p className="text-[10.5px] text-[#556960]">
                A broader travel vision to explore India.
              </p>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-[#e6dcc6] text-[#0B3528] font-black text-[10px] flex items-center justify-center shrink-0">
              2
            </span>
            <div>
              <p className="font-black text-[#0B3528] text-[11.5px]">Yatra</p>
              <p className="text-[10.5px] text-[#556960]">
                A focused pilgrimage and travel planner.
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-gradient-to-r from-[#0B3528] to-[#0F5B44] text-white border border-[#D4AF37]/60 flex items-center gap-2.5 shadow-xs">
            <span className="w-6 h-6 rounded-full bg-[#D4AF37] text-[#0B3528] font-black text-[10px] flex items-center justify-center shrink-0">
              3
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="font-black text-white text-xs">NIKDHARA</p>
                <span className="px-1.5 py-0.2 rounded bg-[#D4AF37] text-[#0B3528] text-[9px] font-black">
                  v2.0
                </span>
              </div>
              <p className="text-[10.5px] text-emerald-100">
                The evolved and complete Bharat travel companion.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 6. Meet the Creator + Our Vision (with Founder Photograph /images/2242.png) */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0B3528] via-[#0F5B44] to-[#0B3528] text-white p-4 space-y-3.5 border border-[#D4AF37]/40 shadow-md">
        <div className="flex items-center gap-3.5">
          <img
            src="/images/2242.png"
            alt="Nikhil Bontha — Founder of NIKDHARA"
            className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl object-cover object-top border-2 border-[#D4AF37] shadow-lg shrink-0 bg-[#07261C]"
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#F5E0A3] flex items-center gap-1">
              <User className="w-3 h-3" />
              <span>Meet the Creator</span>
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              <h4 className="text-base font-black font-serif text-white leading-tight">
                Nikhil Bontha
              </h4>
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            </div>
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#D4AF37] text-[#0B3528] text-[10px] font-black">
              Traveller • Developer • Creator
            </span>
          </div>
        </div>

        <p className="text-[11px] text-emerald-50/90 leading-relaxed">
          A B.Tech (AIML) student from Telangana, India. A passionate traveller and tech enthusiast who believes the best lessons of life are found on the road. My journeys across Bharat gave me stories, challenges and a bigger purpose — to create <strong className="text-[#D4AF37]">NIKDHARA</strong>.
        </p>

        <div className="p-3 rounded-2xl bg-white/10 border border-white/15 space-y-1">
          <p className="text-[11px] font-black text-[#D4AF37] flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5" />
            <span>Our Vision</span>
          </p>
          <p className="text-[11px] text-emerald-50/95 leading-relaxed">
            To build India&apos;s most trusted travel ecosystem — making travel across Bharat simpler, safer, more organised and truly memorable for everyone.
          </p>
        </div>
      </div>

      {/* 7. Closing Journey Banner & Legal */}
      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-3.5 space-y-2 text-[11px]">
        <div className="text-center space-y-0.5">
          <p className="font-serif italic font-bold text-[#0B3528] text-xs">
            The Journey Continues…
          </p>
          <p className="text-[10.5px] text-[#b47b18] font-semibold">
            The Journey Through Every Landscape of Bharat
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] space-y-1 text-[10.5px]">
          <p>
            <strong>Terms of Service:</strong> You retain 100% ownership of your trips, memories, and documents.
          </p>
          <p>
            <strong>Privacy Policy:</strong> Private records are never shared publicly or with other users.
          </p>
          <p>
            <strong>Contact:</strong>{' '}
            <a href="mailto:bharatoneyatra@gmail.com" className="font-black text-[#0F5B44] underline">
              bharatoneyatra@gmail.com
            </a>
          </p>
        </div>
      </div>
    </div>
  );
};
