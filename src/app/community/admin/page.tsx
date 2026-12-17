'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  FileText,
  HardDrive,
  Scale,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { buildManualCommunityDataExport } from '@/lib/community/settings-privacy-service';

interface ModerationReport {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  status: 'open' | 'warned' | 'resolved' | 'dismissed';
  createdAt: string;
}

const BANNED_WORDS_KEY = 'nikdhara_admin_banned_words_v1';
const AUDIT_LOG_KEY = 'nikdhara_admin_audit_log_v1';

export default function CommunityAdminPage() {
  const { darkMode } = useCommunityTheme();
  const [userId, setUserId] = useState<string>('guest');
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [bannedWords, setBannedWords] = useState<string[]>(['scam', 'spamlink', 'fakebooking']);
  const [newBannedWord, setNewBannedWord] = useState('');
  const [auditLog, setAuditLog] = useState<string[]>([]);
  const [storageStats, setStorageStats] = useState<{
    publicCount: number;
    privateCount: number;
    profilesCount: number;
    postsCount: number;
  }>({ publicCount: 0, privateCount: 0, profilesCount: 0, postsCount: 0 });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const sb = getSupabaseClient();
      let uid = 'guest';
      if (sb) {
        const { data } = await sb.auth.getUser();
        uid = data.user?.id || 'guest';

        try {
          const [profRes, postRes, repRes] = await Promise.all([
            sb.from('community_profiles').select('user_id', { count: 'exact', head: true }),
            sb.from('community_posts').select('id', { count: 'exact', head: true }),
            sb.from('community_reports').select('*').order('created_at', { ascending: false }).limit(20),
          ]);
          if (active) {
            setStorageStats((prev) => ({
              ...prev,
              profilesCount: profRes.count || 0,
              postsCount: postRes.count || 0,
            }));
            if (Array.isArray(repRes.data)) {
              setReports(
                repRes.data.map((r: Record<string, unknown>) => ({
                  id: String(r.id),
                  targetType: String(r.target_type || 'post'),
                  targetId: String(r.target_id || ''),
                  reason: String(r.reason || 'Reported content'),
                  status: (r.status as ModerationReport['status']) || 'open',
                  createdAt: String(r.created_at || new Date().toISOString()),
                }))
              );
            }
          }
        } catch {
          // Tables not provisioned yet
        }
      }
      if (!active) return;
      setUserId(uid);
      if (typeof window !== 'undefined') {
        try {
          const bw = window.localStorage.getItem(BANNED_WORDS_KEY);
          if (bw) setBannedWords(JSON.parse(bw) as string[]);
          const al = window.localStorage.getItem(AUDIT_LOG_KEY);
          if (al) setAuditLog(JSON.parse(al) as string[]);
        } catch {
          // Ignore
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const appendAudit = (entry: string) => {
    const line = `${new Date().toISOString().slice(0, 19).replace('T', ' ')} · ${entry}`;
    const next = [line, ...auditLog].slice(0, 50);
    setAuditLog(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(AUDIT_LOG_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
  };

  const handleExportAll = async () => {
    const json = await buildManualCommunityDataExport(userId);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nikdhara-admin-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    appendAudit('Manual JSON backup exported');
    setStatusMsg('Manual database & metadata backup downloaded.');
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
          <ShieldAlert className="w-5 h-5 text-[#0F5B44]" />
          <span>Safety, Moderation &amp; Free-Tier Admin</span>
        </h1>
        <p className="text-xs opacity-75">
          Supabase Free quota monitor, manual backup export, moderation queue, rate limits &amp; legal compliance
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-600 text-white px-3 py-2 text-xs font-bold">
          {statusMsg}
        </div>
      )}

      {/* Supabase Free Tier Usage & Warnings */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardClass}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-black flex items-center gap-1.5">
            <HardDrive className="w-4 h-4 text-[#0F5B44]" />
            <span>Supabase Free Plan Limits &amp; Backup</span>
          </h2>
          <button
            type="button"
            onClick={() => void handleExportAll()}
            className="px-3.5 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Manual Backup Export</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className={`rounded-xl border p-3 ${inputClass}`}>
            <p className="opacity-75 text-[11px]">Profiles</p>
            <p className="text-lg font-black">{storageStats.profilesCount}</p>
          </div>
          <div className={`rounded-xl border p-3 ${inputClass}`}>
            <p className="opacity-75 text-[11px]">Posts &amp; Reels</p>
            <p className="text-lg font-black">{storageStats.postsCount}</p>
          </div>
          <div className={`rounded-xl border p-3 ${inputClass}`}>
            <p className="opacity-75 text-[11px]">DB / Storage Cap</p>
            <p className="text-sm font-black">500 MB / 1 GB</p>
          </div>
          <div className={`rounded-xl border p-3 ${inputClass}`}>
            <p className="opacity-75 text-[11px]">User Media Quota</p>
            <p className="text-sm font-black">50 MB / User</p>
          </div>
        </div>

        <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-900 p-3 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Supabase Free includes 2 GB monthly egress and no automated backups. Keep photos ≤ 500 KB
            JPEG, reels ≤ 30s / 15 MB, and run Manual Backup Export regularly.
          </span>
        </div>
      </div>

      {/* Report Queue */}
      <div className={`rounded-2xl border p-4 space-y-2.5 ${cardClass}`}>
        <h2 className="text-sm font-black flex items-center gap-1.5">
          <Database className="w-4 h-4 text-[#0F5B44]" />
          <span>Moderation Report Queue ({reports.length})</span>
        </h2>
        {reports.length === 0 ? (
          <p className="text-xs opacity-75">No open user reports in queue.</p>
        ) : (
          <div className="space-y-2">
            {reports.map((r) => (
              <div key={r.id} className={`rounded-xl border p-3 text-xs space-y-1.5 ${inputClass}`}>
                <div className="flex items-center justify-between">
                  <span className="font-bold">
                    {r.targetType.toUpperCase()} · {r.targetId}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-[10px] font-bold uppercase">
                    {r.status}
                  </span>
                </div>
                <p className="opacity-85">Reason: {r.reason}</p>
                <div className="flex gap-1.5">
                  {(['warned', 'resolved', 'dismissed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setReports((prev) =>
                          prev.map((x) => (x.id === r.id ? { ...x, status: st } : x))
                        );
                        appendAudit(`Report ${r.id} marked ${st}`);
                      }}
                      className="px-2.5 py-1 rounded-full border border-[#0F5B44] text-[10.5px] font-bold capitalize"
                    >
                      Mark {st}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Banned Words & Rate Limits */}
      <div className={`rounded-2xl border p-4 space-y-2.5 ${cardClass}`}>
        <h2 className="text-sm font-black flex items-center gap-1.5">
          <UserCheck className="w-4 h-4 text-[#0F5B44]" />
          <span>Banned Words &amp; Rate Limits</span>
        </h2>
        <p className="text-[11px] opacity-75">
          Active free-tier rate limits: Max 10 media/post · Photos ≤ 500 KB · Videos ≤ 30s &amp; 15 MB · 100 KB max comment length.
        </p>
        <div className="flex gap-2">
          <input
            type="text"
            value={newBannedWord}
            onChange={(e) => setNewBannedWord(e.target.value)}
            placeholder="Add banned word..."
            className={`flex-1 px-3 py-2 rounded-xl border text-xs ${inputClass}`}
          />
          <button
            type="button"
            onClick={() => {
              const w = newBannedWord.trim().toLowerCase();
              if (!w) return;
              const next = Array.from(new Set([...bannedWords, w]));
              setBannedWords(next);
              setNewBannedWord('');
              if (typeof window !== 'undefined') {
                window.localStorage.setItem(BANNED_WORDS_KEY, JSON.stringify(next));
              }
              appendAudit(`Added banned word: ${w}`);
            }}
            className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
          >
            Add
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {bannedWords.map((w) => (
            <span key={w} className={`px-2.5 py-0.5 rounded-full border text-[11px] ${inputClass}`}>
              {w}
            </span>
          ))}
        </div>
      </div>

      {/* Audit Log */}
      {auditLog.length > 0 && (
        <div className={`rounded-2xl border p-4 space-y-2 ${cardClass}`}>
          <h2 className="text-sm font-black flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-[#0F5B44]" />
            <span>Moderation &amp; Backup Audit Log</span>
          </h2>
          <div className="space-y-1 text-[11px] font-mono opacity-85 max-h-40 overflow-y-auto">
            {auditLog.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        </div>
      )}

      {/* Terms, Privacy, Guidelines, Grievance Officer */}
      <div className={`rounded-2xl border p-4 space-y-2 text-xs ${cardClass}`}>
        <h2 className="text-sm font-black flex items-center gap-1.5">
          <Scale className="w-4 h-4 text-[#0F5B44]" />
          <span>Terms, Privacy Policy, Community Guidelines &amp; Grievance Officer</span>
        </h2>
        <p className="opacity-85">
          <strong>Community Guidelines:</strong> Share authentic Bharat travel experiences, respect
          local temples and heritage sites, never post private booking PNRs or personal documents
          publicly, and respect fellow travellers.
        </p>
        <p className="opacity-85">
          <strong>Privacy Policy:</strong> Private account, followers-only, and Close Friends media are
          stored strictly in private signed-URL storage (`community-private-media`). Zero paid ads or
          third-party data brokers.
        </p>
        <p className="opacity-85">
          <strong>Grievance Officer (IT Rules India):</strong> NIKDHARA Safety Team ·
          support@nikdhara.app · Response SLA: within 24 hours, resolution within 15 days.
        </p>
      </div>
    </div>
  );
}
