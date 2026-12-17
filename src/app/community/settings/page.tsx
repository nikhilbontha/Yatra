'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Download,
  EyeOff,
  Globe,
  KeyRound,
  LogOut,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import {
  buildManualCommunityDataExport,
  CommunityLanguage,
  CommunityPrivacySettings,
  DEFAULT_PRIVACY_SETTINGS,
  getCommunityPrivacySettings,
  saveCommunityPrivacySettings,
} from '@/lib/community/settings-privacy-service';

export default function CommunitySettingsPage() {
  const { darkMode, toggleTheme } = useCommunityTheme();
  const [userId, setUserId] = useState<string>('guest');
  const [email, setEmail] = useState<string>('');
  const [settings, setSettings] = useState<CommunityPrivacySettings>(DEFAULT_PRIVACY_SETTINGS);
  const [wasPrivate, setWasPrivate] = useState(false);
  const [hiddenWordInput, setHiddenWordInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const sb = getSupabaseClient();
      let uid = 'guest';
      if (sb) {
        const { data } = await sb.auth.getUser();
        if (data.user) {
          uid = data.user.id;
          if (active) setEmail(data.user.email || '');
        }
      }
      if (!active) return;
      setUserId(uid);
      const loaded = getCommunityPrivacySettings(uid);
      setSettings(loaded);
      setWasPrivate(loaded.isPrivateAccount);
    })();
    return () => {
      active = false;
    };
  }, []);

  const updateAndSave = async (patch: Partial<CommunityPrivacySettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await saveCommunityPrivacySettings(userId, next, wasPrivate);
    setWasPrivate(next.isPrivateAccount);
    setStatusMsg('Settings saved.');
    setTimeout(() => setStatusMsg(null), 2000);
  };

  const handlePasswordUpdate = async () => {
    const sb = getSupabaseClient();
    if (!sb || newPassword.length < 8) {
      setStatusMsg('Enter a password of at least 8 characters.');
      return;
    }
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) {
      setStatusMsg(error.message);
    } else {
      setNewPassword('');
      setStatusMsg('Password updated successfully.');
    }
  };

  const handleDownloadExport = async () => {
    setExporting(true);
    try {
      const json = await buildManualCommunityDataExport(userId);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nikdhara-community-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('Manual JSON export downloaded.');
    } finally {
      setExporting(false);
    }
  };

  const handleSignOutAll = async () => {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut({ scope: 'global' });
      setStatusMsg('Signed out from all devices.');
    }
  };

  const cardClass = darkMode
    ? 'bg-[#0F241D] border-[#214539] text-[#F4EFE4]'
    : 'bg-white border-[#E5DEC9] text-[#11261E]';
  const inputClass = darkMode
    ? 'bg-[#091512] border-[#214539] text-[#F4EFE4]'
    : 'bg-[#FAF5EA] border-[#E5DEC9] text-[#11261E]';

  return (
    <div className="space-y-4">
      <div className={`rounded-2xl border p-4 space-y-1 ${cardClass}`}>
        <h1 className="text-lg font-black flex items-center gap-2">
          <Sliders className="w-5 h-5 text-[#0F5B44]" />
          <span>Settings &amp; Privacy</span>
        </h1>
        <p className="text-xs opacity-75">
          Account security, privacy controls, hidden words, language (`en`/`hi`/`bn`), data saver &amp; manual backup export
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-600 text-white px-3 py-2 text-xs font-bold">
          {statusMsg}
        </div>
      )}

      {/* Privacy Controls */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardClass}`}>
        <h2 className="text-sm font-black flex items-center gap-1.5">
          <Shield className="w-4 h-4 text-[#0F5B44]" />
          <span>Account &amp; Content Privacy</span>
        </h2>

        <label className="flex items-center justify-between gap-3 text-xs font-semibold">
          <div>
            <p className="font-bold">Private Account</p>
            <p className="text-[11px] opacity-75">
              Only approved followers can see your posts. Switching to private moves media to private storage.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.isPrivateAccount}
            onChange={(e) => void updateAndSave({ isPrivateAccount: e.target.checked })}
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div>
            <label className="block text-[11px] font-bold mb-1">Who can comment</label>
            <select
              value={settings.whoCanComment}
              onChange={(e) =>
                void updateAndSave({
                  whoCanComment: e.target.value as CommunityPrivacySettings['whoCanComment'],
                })
              }
              className={`w-full px-2.5 py-2 rounded-xl border ${inputClass}`}
            >
              <option value="everyone">Everyone</option>
              <option value="followers">Followers Only</option>
              <option value="nobody">Nobody</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold mb-1">Who can message (DM)</label>
            <select
              value={settings.whoCanDm}
              onChange={(e) =>
                void updateAndSave({
                  whoCanDm: e.target.value as CommunityPrivacySettings['whoCanDm'],
                })
              }
              className={`w-full px-2.5 py-2 rounded-xl border ${inputClass}`}
            >
              <option value="everyone">Everyone</option>
              <option value="followers">Followers Only</option>
              <option value="nobody">Nobody</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold mb-1">Who can tag you</label>
            <select
              value={settings.whoCanTag}
              onChange={(e) =>
                void updateAndSave({
                  whoCanTag: e.target.value as CommunityPrivacySettings['whoCanTag'],
                })
              }
              className={`w-full px-2.5 py-2 rounded-xl border ${inputClass}`}
            >
              <option value="everyone">Everyone</option>
              <option value="followers">Followers Only</option>
              <option value="nobody">Nobody</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-xs font-semibold pt-1">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.showVisitedMapPublicly}
              onChange={(e) => void updateAndSave({ showVisitedMapPublicly: e.target.checked })}
            />
            <span>Show Travel Passport Map on Profile</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.showTripsOnProfile}
              onChange={(e) => void updateAndSave({ showTripsOnProfile: e.target.checked })}
            />
            <span>Show Public Trips Tab</span>
          </label>
        </div>
      </div>

      {/* Hidden Words */}
      <div className={`rounded-2xl border p-4 space-y-2.5 ${cardClass}`}>
        <h2 className="text-sm font-black flex items-center gap-1.5">
          <EyeOff className="w-4 h-4 text-[#0F5B44]" />
          <span>Hidden Words Filter</span>
        </h2>
        <div className="flex gap-2">
          <input
            type="text"
            value={hiddenWordInput}
            onChange={(e) => setHiddenWordInput(e.target.value)}
            placeholder="Add word or phrase to filter..."
            className={`flex-1 px-3 py-2 rounded-xl border text-xs ${inputClass}`}
          />
          <button
            type="button"
            onClick={() => {
              const w = hiddenWordInput.trim();
              if (!w) return;
              const next = Array.from(new Set([...settings.hiddenWords, w]));
              setHiddenWordInput('');
              void updateAndSave({ hiddenWords: next });
            }}
            className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
          >
            Add
          </button>
        </div>
        {settings.hiddenWords.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {settings.hiddenWords.map((w) => (
              <span
                key={w}
                className={`px-2.5 py-1 rounded-full border text-xs flex items-center gap-1.5 ${inputClass}`}
              >
                <span>{w}</span>
                <button
                  type="button"
                  onClick={() =>
                    void updateAndSave({
                      hiddenWords: settings.hiddenWords.filter((x) => x !== w),
                    })
                  }
                  className="text-rose-500 font-bold"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Language, Theme, Data Saver */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardClass}`}>
        <h2 className="text-sm font-black flex items-center gap-1.5">
          <Globe className="w-4 h-4 text-[#0F5B44]" />
          <span>Display, Language &amp; Data Saver</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div>
            <label className="block text-[11px] font-bold mb-1">Language</label>
            <select
              value={settings.language}
              onChange={(e) => void updateAndSave({ language: e.target.value as CommunityLanguage })}
              className={`w-full px-2.5 py-2 rounded-xl border ${inputClass}`}
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="bn">বাংলা (Bengali)</option>
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={toggleTheme}
              className={`w-full px-3 py-2 rounded-xl border font-bold ${inputClass}`}
            >
              Theme: {darkMode ? 'Dark Mode' : 'Light Mode'}
            </button>
          </div>
          <label className={`flex items-center gap-2 px-3 py-2 rounded-xl border font-bold ${inputClass}`}>
            <input
              type="checkbox"
              checked={settings.dataSaverMode}
              onChange={(e) => void updateAndSave({ dataSaverMode: e.target.checked })}
            />
            <span>Data Saver (Low-bandwidth)</span>
          </label>
        </div>
      </div>

      {/* Security, Manual Export & Quick Links */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardClass}`}>
        <h2 className="text-sm font-black flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-[#0F5B44]" />
          <span>Security, Export &amp; Account</span>
        </h2>
        {email && <p className="text-xs opacity-75">Signed in as: {email}</p>}

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 chars)"
            className={`flex-1 px-3 py-2 rounded-xl border text-xs ${inputClass}`}
          />
          <button
            type="button"
            onClick={() => void handlePasswordUpdate()}
            className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
          >
            Update Password
          </button>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleDownloadExport()}
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${inputClass}`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting ? 'Preparing Export...' : 'Export My Data (JSON)'}</span>
          </button>

          <Link
            href="/community/creator"
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold ${inputClass}`}
          >
            Creator Insights
          </Link>

          <Link
            href="/community/admin"
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold ${inputClass}`}
          >
            Safety &amp; Admin
          </Link>

          <button
            type="button"
            onClick={() => void handleSignOutAll()}
            className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out All Devices</span>
          </button>
        </div>
      </div>
    </div>
  );
}
