'use client';

import React, { useEffect, useState } from 'react';
import { Calendar, Lock, MapPin, Plus, ShieldCheck, Users } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { CommunityProfileRecord, getCommunityProfile } from '@/lib/community/profile-service';
import {
  createGroupMeetup,
  createTravelGroup,
  getTravelBuddyOptIn,
  GroupMeetupRecord,
  isAdultDob,
  listGroupMeetups,
  listTravelBuddyListings,
  listTravelGroups,
  postTravelBuddyListing,
  RsvpStatus,
  setMeetupRsvp,
  setTravelBuddyOptIn,
  toggleBuddyInterest,
  toggleJoinTravelGroup,
  TravelBuddyListing,
  TravelGroupRecord,
} from '@/lib/community/groups-qa-service';

type GroupsTab = 'groups' | 'meetups' | 'buddy';

export default function CommunityGroupsPage() {
  const { darkMode } = useCommunityTheme();
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<CommunityProfileRecord | null>(null);
  const [tab, setTab] = useState<GroupsTab>('groups');

  const [groups, setGroups] = useState<TravelGroupRecord[]>([]);
  const [meetups, setMeetups] = useState<GroupMeetupRecord[]>([]);
  const [buddyListings, setBuddyListings] = useState<TravelBuddyListing[]>([]);
  const [buddyOptIn, setBuddyOptIn] = useState(false);

  // Create group form
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [gName, setGName] = useState('');
  const [gDesc, setGDesc] = useState('');
  const [gRules, setGRules] = useState('');
  const [gRegion, setGRegion] = useState('');
  const [gPrivate, setGPrivate] = useState(false);

  // Create meetup form
  const [showNewMeetup, setShowNewMeetup] = useState(false);
  const [mGroupId, setMGroupId] = useState('');
  const [mTitle, setMTitle] = useState('');
  const [mLoc, setMLoc] = useState('');
  const [mDate, setMDate] = useState('');

  // Create buddy form
  const [bDest, setBDest] = useState('');
  const [bDates, setBDates] = useState('');
  const [bStyle, setBStyle] = useState('Backpacking');
  const [bNote, setBNote] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const sb = getSupabaseClient();
      if (sb) {
        const { data } = await sb.auth.getUser();
        if (data.user && active) {
          setUserId(data.user.id);
          setBuddyOptIn(getTravelBuddyOptIn(data.user.id));
          const prof = await getCommunityProfile(data.user.id);
          if (prof && active) setProfile(prof);
        }
      }
      if (active) {
        const g = listTravelGroups();
        setGroups(g);
        if (g.length > 0) setMGroupId(g[0].id);
        setMeetups(listGroupMeetups());
        setBuddyListings(listTravelBuddyListings());
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const cardClass = darkMode
    ? 'bg-[#0F241D] border-[#214539] text-[#F4EFE4]'
    : 'bg-white border-[#E5DEC9] text-[#11261E]';
  const inputClass = darkMode
    ? 'bg-[#091512] border-[#214539] text-[#F4EFE4]'
    : 'bg-[#FAF5EA] border-[#E5DEC9] text-[#11261E]';

  const isAdult = profile ? isAdultDob(profile.dob) : false;

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !gName.trim()) return;
    const created = createTravelGroup({
      name: gName,
      description: gDesc,
      rules: gRules,
      regionTag: gRegion,
      isPrivate: gPrivate,
      adminUserId: userId,
      adminUsername: profile?.username || 'traveller',
    });
    setGroups(listTravelGroups());
    setMGroupId(created.id);
    setGName('');
    setGDesc('');
    setGRules('');
    setGRegion('');
    setShowNewGroup(false);
  };

  const handleCreateMeetup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !mTitle.trim()) return;
    const grp = groups.find((g) => g.id === mGroupId);
    createGroupMeetup({
      groupId: grp?.id || 'general',
      groupName: grp?.name || 'Bharat Travellers',
      title: mTitle,
      location: mLoc || 'TBD',
      dateTimeIso: mDate || new Date().toISOString(),
      organizerUserId: userId,
      organizerUsername: profile?.username || 'traveller',
    });
    setMeetups(listGroupMeetups());
    setMTitle('');
    setMLoc('');
    setMDate('');
    setShowNewMeetup(false);
  };

  const handleCreateBuddy = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !bDest.trim()) return;
    postTravelBuddyListing({
      userId,
      username: profile?.username || 'traveller',
      destination: bDest,
      dateRange: bDates || 'Flexible',
      travelStyle: bStyle,
      note: bNote,
    });
    setBuddyListings(listTravelBuddyListings());
    setBDest('');
    setBDates('');
    setBNote('');
  };

  return (
    <div className="space-y-4">
      <div className={`rounded-2xl border p-4 space-y-3 ${cardClass}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-lg font-black flex items-center gap-2">
              <Users className="w-5 h-5 text-[#0F5B44]" />
              <span>Travel Groups, Meetups &amp; Buddy Board</span>
            </h1>
            <p className="text-xs opacity-75">
              Join regional travel circles, RSVP to meetups, or opt in to 18+ Travel Buddy
            </p>
          </div>
        </div>

        <div className="flex gap-1.5 flex-wrap">
          {(
            [
              { id: 'groups', label: `Groups (${groups.length})` },
              { id: 'meetups', label: `Meetups (${meetups.length})` },
              { id: 'buddy', label: 'Travel Buddy (18+)' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                tab === t.id ? 'bg-[#0F5B44] text-white border-[#0F5B44]' : inputClass
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Groups Tab */}
      {tab === 'groups' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowNewGroup((s) => !s)}
              className="px-3.5 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-4 h-4" />
              <span>Create Group</span>
            </button>
          </div>

          {showNewGroup && (
            <form onSubmit={handleCreateGroup} className={`rounded-2xl border p-4 space-y-2.5 ${cardClass}`}>
              <h2 className="text-xs font-black">New Travel Group</h2>
              <input
                type="text"
                value={gName}
                onChange={(e) => setGName(e.target.value)}
                placeholder="Group name (e.g., Kedarnath Monsoon Trekkers)"
                className={`w-full px-3 py-2 rounded-xl border text-xs ${inputClass}`}
              />
              <input
                type="text"
                value={gRegion}
                onChange={(e) => setGRegion(e.target.value)}
                placeholder="Region (e.g., Uttarakhand, Kerala, North East)"
                className={`w-full px-3 py-2 rounded-xl border text-xs ${inputClass}`}
              />
              <textarea
                value={gDesc}
                onChange={(e) => setGDesc(e.target.value)}
                placeholder="Group description..."
                rows={2}
                className={`w-full px-3 py-2 rounded-xl border text-xs ${inputClass}`}
              />
              <input
                type="text"
                value={gRules}
                onChange={(e) => setGRules(e.target.value)}
                placeholder="Group rules..."
                className={`w-full px-3 py-2 rounded-xl border text-xs ${inputClass}`}
              />
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={gPrivate}
                  onChange={(e) => setGPrivate(e.target.checked)}
                />
                <span>Private group (requires admin approval to join)</span>
              </label>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
              >
                Create Group
              </button>
            </form>
          )}

          {groups.length === 0 ? (
            <div className={`rounded-2xl border p-6 text-center text-xs ${cardClass}`}>
              No travel groups created yet. Start the first group for your favourite Bharat region!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {groups.map((g) => {
                const isMember = userId ? g.memberIds.includes(userId) : false;
                const isPending = userId ? g.pendingRequestIds.includes(userId) : false;
                return (
                  <div key={g.id} className={`rounded-2xl border p-4 space-y-2 ${cardClass}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-black flex items-center gap-1.5">
                          {g.isPrivate && <Lock className="w-3.5 h-3.5 text-amber-500" />}
                          <span>{g.name}</span>
                        </p>
                        <p className="text-[11px] opacity-75">
                          {g.regionTag} · Admin @{g.adminUsername} · {g.memberIds.length} member(s)
                        </p>
                      </div>
                      {userId && (
                        <button
                          type="button"
                          onClick={() => setGroups(toggleJoinTravelGroup(g.id, userId))}
                          className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                            isMember
                              ? 'border border-[#0F5B44] text-[#0F5B44] dark:text-emerald-300'
                              : 'bg-[#0F5B44] text-white'
                          }`}
                        >
                          {isMember ? 'Joined' : isPending ? 'Requested' : g.isPrivate ? 'Request' : 'Join'}
                        </button>
                      )}
                    </div>
                    {g.description && <p className="text-xs opacity-85">{g.description}</p>}
                    <p className="text-[10.5px] opacity-70">Rules: {g.rules}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Meetups Tab */}
      {tab === 'meetups' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowNewMeetup((s) => !s)}
              className="px-3.5 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-4 h-4" />
              <span>Schedule Meetup</span>
            </button>
          </div>

          {showNewMeetup && (
            <form onSubmit={handleCreateMeetup} className={`rounded-2xl border p-4 space-y-2.5 ${cardClass}`}>
              <h2 className="text-xs font-black">New Traveller Meetup</h2>
              {groups.length > 0 && (
                <select
                  value={mGroupId}
                  onChange={(e) => setMGroupId(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-xs ${inputClass}`}
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="Meetup title (e.g., Ganga Aarti Evening Walk)"
                className={`w-full px-3 py-2 rounded-xl border text-xs ${inputClass}`}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={mLoc}
                  onChange={(e) => setMLoc(e.target.value)}
                  placeholder="Location (e.g., Dashashwamedh Ghat)"
                  className={`px-3 py-2 rounded-xl border text-xs ${inputClass}`}
                />
                <input
                  type="datetime-local"
                  value={mDate}
                  onChange={(e) => setMDate(e.target.value)}
                  className={`px-3 py-2 rounded-xl border text-xs ${inputClass}`}
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
              >
                Post Meetup
              </button>
            </form>
          )}

          {meetups.length === 0 ? (
            <div className={`rounded-2xl border p-6 text-center text-xs ${cardClass}`}>
              No upcoming meetups scheduled yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {meetups.map((m) => {
                const myRsvp: RsvpStatus = (userId && m.rsvpsByUser[userId]) || 'none';
                const goingCount = Object.values(m.rsvpsByUser).filter((v) => v === 'going').length;
                return (
                  <div key={m.id} className={`rounded-2xl border p-4 space-y-2 ${cardClass}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-black">{m.title}</p>
                        <p className="text-[11px] opacity-75">
                          {m.groupName} · Hosted by @{m.organizerUsername}
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                        {goingCount} Going
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] opacity-80">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {m.location}
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> {new Date(m.dateTimeIso).toLocaleString()}
                      </span>
                    </div>
                    {userId && (
                      <div className="flex gap-1.5 pt-1">
                        {(['going', 'interested', 'none'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setMeetups(setMeetupRsvp(m.id, userId, st))}
                            className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
                              myRsvp === st
                                ? 'bg-[#0F5B44] text-white border-[#0F5B44]'
                                : inputClass
                            }`}
                          >
                            {st === 'going' ? 'Going' : st === 'interested' ? 'Interested' : 'Not Going'}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Travel Buddy 18+ Opt-In Tab */}
      {tab === 'buddy' && (
        <div className="space-y-3">
          <div className={`rounded-2xl border p-4 space-y-2 ${cardClass}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#0F5B44]" />
                <div>
                  <h2 className="text-sm font-black">Opt-in Travel Buddy Board (18+ Only)</h2>
                  <p className="text-[11px] opacity-75">
                    Strictly opt-in for verified adult travellers (18+ DOB). Safety first: meet in
                    public places.
                  </p>
                </div>
              </div>
              {userId && isAdult && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !buddyOptIn;
                    setTravelBuddyOptIn(userId, next);
                    setBuddyOptIn(next);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold ${
                    buddyOptIn ? 'bg-emerald-600 text-white' : 'bg-[#0F5B44] text-white'
                  }`}
                >
                  {buddyOptIn ? 'Opted In ✓' : 'Opt In'}
                </button>
              )}
            </div>

            {!userId ? (
              <p className="text-xs text-amber-600 dark:text-amber-300 font-semibold">
                Sign in with an 18+ verified traveller profile to access the Travel Buddy board.
              </p>
            ) : !isAdult ? (
              <p className="text-xs text-rose-600 dark:text-rose-300 font-semibold">
                Travel Buddy board is restricted to travellers aged 18+ (based on your profile DOB).
              </p>
            ) : !buddyOptIn ? (
              <p className="text-xs opacity-80">
                Click &ldquo;Opt In&rdquo; above to view or post Travel Buddy requests.
              </p>
            ) : (
              <form onSubmit={handleCreateBuddy} className="space-y-2 pt-2 border-t border-black/10">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={bDest}
                    onChange={(e) => setBDest(e.target.value)}
                    placeholder="Destination (e.g., Spiti)"
                    className={`px-3 py-2 rounded-xl border text-xs ${inputClass}`}
                  />
                  <input
                    type="text"
                    value={bDates}
                    onChange={(e) => setBDates(e.target.value)}
                    placeholder="Dates (e.g., 10–18 May)"
                    className={`px-3 py-2 rounded-xl border text-xs ${inputClass}`}
                  />
                  <select
                    value={bStyle}
                    onChange={(e) => setBStyle(e.target.value)}
                    className={`px-3 py-2 rounded-xl border text-xs ${inputClass}`}
                  >
                    <option value="Backpacking">Backpacking</option>
                    <option value="Pilgrimage">Pilgrimage</option>
                    <option value="Trekking">Trekking</option>
                    <option value="Road Trip">Road Trip</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={bNote}
                  onChange={(e) => setBNote(e.target.value)}
                  placeholder="Share route idea & group preference..."
                  className={`w-full px-3 py-2 rounded-xl border text-xs ${inputClass}`}
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
                >
                  Post Buddy Request
                </button>
              </form>
            )}
          </div>

          {userId && isAdult && buddyOptIn && buddyListings.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {buddyListings.map((b) => {
                const interested = b.interestedUserIds.includes(userId);
                return (
                  <div key={b.id} className={`rounded-2xl border p-4 space-y-1.5 ${cardClass}`}>
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-black">{b.destination}</p>
                      <span className="text-[11px] font-bold opacity-75">{b.travelStyle}</span>
                    </div>
                    <p className="text-[11px] opacity-75">
                      @{b.username} · {b.dateRange}
                    </p>
                    {b.note && <p className="text-xs opacity-85">{b.note}</p>}
                    <button
                      type="button"
                      onClick={() => setBuddyListings(toggleBuddyInterest(b.id, userId))}
                      className={`mt-1 px-3 py-1 rounded-full text-[11px] font-bold ${
                        interested ? 'bg-emerald-600 text-white' : 'bg-[#0F5B44] text-white'
                      }`}
                    >
                      {interested ? 'Interested ✓' : 'Express Interest'} ({b.interestedUserIds.length})
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
