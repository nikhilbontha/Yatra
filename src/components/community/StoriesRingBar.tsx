'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { CommunityProfileRecord } from '@/lib/community/profile-service';
import {
  listActiveStoryGroups,
  StoryAuthorGroup,
} from '@/lib/community/stories-reels-service';
import { StoryCreatorModal } from '@/components/community/StoryCreatorModal';
import { StoryViewerModal } from '@/components/community/StoryViewerModal';

interface Props {
  userId: string;
  profile: CommunityProfileRecord;
  followingIds: string[];
}

export function StoriesRingBar({ userId, profile, followingIds }: Props) {
  const { darkMode } = useCommunityTheme();
  const [groups, setGroups] = useState<StoryAuthorGroup[]>([]);
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<StoryAuthorGroup | null>(null);

  const reload = useCallback(() => {
    setGroups(listActiveStoryGroups(userId, followingIds));
  }, [userId, followingIds]);

  useEffect(() => {
    reload();
  }, [reload]);

  const cardClass = darkMode
    ? 'bg-[#0F241D] border-[#214539] text-[#F4EFE4]'
    : 'bg-white border-[#E5DEC9] text-[#11261E]';

  const myGroup = groups.find((g) => g.userId === userId);
  const otherGroups = groups.filter((g) => g.userId !== userId);

  return (
    <>
      <div className={`rounded-2xl border p-3 flex items-center gap-3 overflow-x-auto ${cardClass}`}>
        {/* Add Story Button */}
        <button
          type="button"
          onClick={() => setCreatorOpen(true)}
          className="flex flex-col items-center gap-1 shrink-0"
        >
          <div className="relative p-0.5 rounded-full bg-gradient-to-tr from-[#FF6B6B] to-[#8B5CF6]">
            <div
              className={`w-12 h-12 rounded-full overflow-hidden flex items-center justify-center ${
                darkMode ? 'bg-[#091512]' : 'bg-[#FAF5EA]'
              }`}
            >
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Plus className={`w-5 h-5 ${darkMode ? 'text-amber-300' : 'text-[#0F5B44]'}`} />
              )}
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#0F5B44] text-white flex items-center justify-center border border-white">
              <Plus className="w-2.5 h-2.5" />
            </span>
          </div>
          <span className="text-[10px] font-bold">Add Story</span>
        </button>

        {/* Own Active Story Ring */}
        {myGroup && (
          <button
            type="button"
            onClick={() => setActiveGroup(myGroup)}
            className="flex flex-col items-center gap-1 shrink-0"
          >
            <div
              className={`p-0.5 rounded-full ${
                myGroup.hasCloseFriendsStory
                  ? 'bg-emerald-500'
                  : 'bg-gradient-to-tr from-amber-500 to-[#0F5B44]'
              }`}
            >
              <div className="w-12 h-12 rounded-full overflow-hidden bg-[#0F5B44] text-white flex items-center justify-center text-xs font-black">
                {myGroup.authorAvatarUrl ? (
                  <img
                    src={myGroup.authorAvatarUrl}
                    alt={myGroup.authorUsername}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  myGroup.authorName.slice(0, 2).toUpperCase()
                )}
              </div>
            </div>
            <span className="text-[10px] font-bold max-w-[56px] truncate">Your Story</span>
          </button>
        )}

        {/* Following Story Rings */}
        {otherGroups.map((grp) => (
          <button
            key={grp.userId}
            type="button"
            onClick={() => setActiveGroup(grp)}
            className="flex flex-col items-center gap-1 shrink-0"
          >
            <div
              className={`p-0.5 rounded-full ${
                grp.hasCloseFriendsStory
                  ? 'bg-emerald-500'
                  : grp.hasUnseen
                  ? 'bg-gradient-to-tr from-[#FF6B6B] to-[#8B5CF6]'
                  : 'bg-gray-400/50'
              }`}
            >
              <div className="w-12 h-12 rounded-full overflow-hidden bg-[#0F5B44] text-white flex items-center justify-center text-xs font-black">
                {grp.authorAvatarUrl ? (
                  <img
                    src={grp.authorAvatarUrl}
                    alt={grp.authorUsername}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  grp.authorName.slice(0, 2).toUpperCase()
                )}
              </div>
            </div>
            <span className="text-[10px] font-bold max-w-[56px] truncate">
              @{grp.authorUsername}
            </span>
          </button>
        ))}

        {!myGroup && otherGroups.length === 0 && (
          <div className="text-xs space-y-0.5">
            <p className="font-bold">24h Travel Stories</p>
            <p className="opacity-75">
              Share a photo or 30s video story with polls, quizzes, or countdowns.
            </p>
          </div>
        )}
      </div>

      {creatorOpen && (
        <StoryCreatorModal
          userId={userId}
          profile={profile}
          onClose={() => setCreatorOpen(false)}
          onCreated={() => {
            setCreatorOpen(false);
            reload();
          }}
        />
      )}

      {activeGroup && (
        <StoryViewerModal
          group={activeGroup}
          viewerId={userId}
          viewerUsername={profile.username}
          onClose={() => setActiveGroup(null)}
          onUpdated={reload}
        />
      )}
    </>
  );
}
