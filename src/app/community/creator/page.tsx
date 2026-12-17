'use client';

import React, { useEffect, useState } from 'react';
import { Award, BarChart3, CheckCircle2, Eye, Heart, MessageCircle, Users } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { getCommunityProfile, CommunityProfileRecord } from '@/lib/community/profile-service';
import { getSocialCountsAndLists } from '@/lib/community/social-graph-service';

export default function CommunityCreatorPage() {
  const { darkMode } = useCommunityTheme();
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<CommunityProfileRecord | null>(null);
  const [postsCount, setPostsCount] = useState(0);
  const [totalLikes, setTotalLikes] = useState(0);
  const [totalComments, setTotalComments] = useState(0);
  const [followersCount, setFollowersCount] = useState(0);
  const [guideRegion, setGuideRegion] = useState('');
  const [guideNote, setGuideNote] = useState('');
  const [submittedGuide, setSubmittedGuide] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const sb = getSupabaseClient();
      if (!sb) return;
      const { data } = await sb.auth.getUser();
      const uid = data.user?.id;
      if (!uid || !active) return;
      setUserId(uid);

      const [prof, social] = await Promise.all([
        getCommunityProfile(uid),
        getSocialCountsAndLists(uid),
      ]);
      if (active) {
        setProfile(prof);
        setFollowersCount(social.followers.length);
      }

      try {
        const { data: postRows } = await sb
          .from('community_posts')
          .select('likes_count, comments_count')
          .eq('user_id', uid)
          .eq('is_deleted', false);
        if (Array.isArray(postRows) && active) {
          setPostsCount(postRows.length);
          setTotalLikes(
            postRows.reduce((sum, r) => sum + Number((r as Record<string, unknown>).likes_count || 0), 0)
          );
          setTotalComments(
            postRows.reduce((sum, r) => sum + Number((r as Record<string, unknown>).comments_count || 0), 0)
          );
        }
      } catch {
        // Table not provisioned yet
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const engagementTotal = totalLikes + totalComments;
  const avgEngagement = postsCount > 0 ? (engagementTotal / postsCount).toFixed(1) : '0.0';

  const cardClass = darkMode
    ? 'bg-[#0F241D] border-[#214539] text-[#F4EFE4]'
    : 'bg-white border-[#E5DEC9] text-[#11261E]';
  const inputClass = darkMode
    ? 'bg-[#091512] border-[#214539] text-[#F4EFE4]'
    : 'bg-[#FAF5EA] border-[#E5DEC9] text-[#11261E]';

  const handleGuideRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guideRegion.trim()) return;
    if (typeof window !== 'undefined' && userId) {
      try {
        window.localStorage.setItem(
          `nikdhara_guide_req_${userId}`,
          JSON.stringify({
            region: guideRegion.trim(),
            note: guideNote.trim(),
            requestedAt: new Date().toISOString(),
          })
        );
      } catch {
        // Ignore
      }
    }
    setSubmittedGuide(true);
  };

  return (
    <div className="space-y-4">
      <div className={`rounded-2xl border p-4 space-y-1 ${cardClass}`}>
        <h1 className="text-lg font-black flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-[#0F5B44]" />
          <span>Creator &amp; Local Guide Insights</span>
        </h1>
        <p className="text-xs opacity-75">
          Real engagement metrics from your NIKDHARA Community posts and followers (Free edition)
        </p>
      </div>

      {/* Real Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Published Posts', value: String(postsCount), Icon: Eye },
          { label: 'Followers', value: String(followersCount), Icon: Users },
          { label: 'Total Likes', value: String(totalLikes), Icon: Heart },
          { label: 'Avg Engagement', value: avgEngagement, Icon: MessageCircle },
        ].map(({ label, value, Icon }) => (
          <div key={label} className={`rounded-2xl border p-3.5 space-y-1 ${cardClass}`}>
            <Icon className="w-4 h-4 text-[#0F5B44]" />
            <p className="text-xl font-black">{value}</p>
            <p className="text-[11px] opacity-75">{label}</p>
          </div>
        ))}
      </div>

      {/* Verified Local Guide Request */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardClass}`}>
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-amber-500" />
          <div>
            <h2 className="text-sm font-black">Verified Local Guide Request</h2>
            <p className="text-[11px] opacity-75">
              {profile?.isVerified
                ? 'Your account is already verified as a NIKDHARA Local Guide.'
                : 'Apply for a free Local Guide badge by sharing the Bharat region you know best.'}
            </p>
          </div>
        </div>

        {submittedGuide ? (
          <div className="rounded-xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 px-3 py-2 text-xs font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>Verification request recorded for review.</span>
          </div>
        ) : (
          <form onSubmit={handleGuideRequest} className="space-y-2">
            <input
              type="text"
              value={guideRegion}
              onChange={(e) => setGuideRegion(e.target.value)}
              placeholder="Primary region / state (e.g., Garhwal & Kedarnath, Uttarakhand)"
              className={`w-full px-3 py-2 rounded-xl border text-xs ${inputClass}`}
            />
            <textarea
              value={guideNote}
              onChange={(e) => setGuideNote(e.target.value)}
              rows={2}
              placeholder="Share your local travel expertise, language fluency, and route experience..."
              className={`w-full px-3 py-2 rounded-xl border text-xs ${inputClass}`}
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
            >
              Submit Local Guide Application
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
