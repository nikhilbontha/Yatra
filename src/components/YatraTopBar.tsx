'use client';

import React, { useEffect, useState } from 'react';
import { Bell, ArrowLeft } from 'lucide-react';

interface YatraTopBarProps {
  onBack?: () => void;
  onOpenProfile?: () => void;
  onOpenNotifications?: () => void;
}

export const YatraTopBar: React.FC<YatraTopBarProps> = ({
  onBack,
  onOpenProfile,
  onOpenNotifications,
}) => {
  const [userAvatar, setUserAvatar] = useState<string>('/images/flow/user-avatar.jpg');

  useEffect(() => {
    const loadAvatar = () => {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('yatra_user_avatar');
        if (stored) setUserAvatar(stored);
      }
    };
    loadAvatar();
    window.addEventListener('yatra_avatar_updated', loadAvatar);
    return () => window.removeEventListener('yatra_avatar_updated', loadAvatar);
  }, []);

  return (
    <header className="relative z-20 w-full bg-[#FAF5EA]/95 backdrop-blur-md border-b border-[#e2d5bd]/60">
      <div className="w-full sm:max-w-2xl lg:max-w-full mx-auto px-3.5 sm:px-5 pt-2.5 pb-2 flex items-center justify-between">
        {/* Left back button (matching Trip Overview) or spacer for exact centering */}
        <div className="w-16 flex items-center justify-start">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="group relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/95 border border-[#e2d5bd] shadow-[0_2px_8px_rgba(12,64,48,0.08)] flex items-center justify-center text-[#0c4030] hover:bg-[#FFFDF8] hover:border-[#d4a359] hover:shadow-[0_4px_14px_rgba(212,163,89,0.25)] active:scale-90 transition-all duration-200 cursor-pointer touch-manipulation"
              aria-label="Back"
              title="Back"
            >
              <ArrowLeft className="w-5 h-5 text-[#0c4030] stroke-[2.4] transition-transform duration-200 group-hover:-translate-x-0.5" />
            </button>
          )}
        </div>

        {/* Center Brand: NIKDHARA • The Journey Through Every Landscape of Bharat */}
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1.5">
            <svg className="w-7 h-4 text-[#0c4030]" viewBox="0 0 100 45" fill="none">
              <path
                d="M10 40 L35 15 L50 28 L72 8 L95 40 Z"
                stroke="#0c4030"
                strokeWidth="4"
                fill="none"
              />
              <path d="M72 8 L72 2" stroke="#d97706" strokeWidth="3" />
              <path d="M72 2 Q78 4 82 2 Q78 8 72 7 Z" fill="#ea580c" />
            </svg>
            <span className="text-xl font-black text-[#0c4030] tracking-wider font-serif leading-none">
              NIKDHARA
            </span>
          </div>
          <div className="flex items-center gap-1 mt-0.5">
            <span className="w-3 h-[1px] bg-[#d4a359]/70" />
            <span className="text-[10px] leading-none text-[#b47b18]">🪷</span>
            <span className="w-3 h-[1px] bg-[#d4a359]/70" />
          </div>
          <span className="text-[8.5px] font-semibold text-[#556960] tracking-wider uppercase mt-0.5 text-center">
            The Journey Through Every Landscape of Bharat
          </span>
        </div>

        {/* Right Action Icons: Bell & Profile Avatar */}
        <div className="flex items-center justify-end gap-2 w-16">
          <button
            type="button"
            onClick={onOpenNotifications || onOpenProfile}
            className="relative w-8 h-8 rounded-full hover:bg-[#e2d5bd]/40 text-[#0c4030] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Notifications"
          >
            <Bell className="w-4.5 h-4.5 stroke-[2]" />
            <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#ea580c]" />
          </button>
          <div
            className="w-8 h-8 rounded-full overflow-hidden border-2 border-[#d4af37] shadow-xs cursor-pointer bg-amber-900 active:scale-95 transition-transform shrink-0"
            title="Pilgrim Profile & Settings"
            role="button"
            tabIndex={0}
            aria-label="Open Pilgrim Profile"
            onClick={onOpenProfile}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && onOpenProfile) onOpenProfile();
            }}
          >
            <img
              src={userAvatar}
              alt="Pilgrim Avatar"
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
          </div>
        </div>
      </div>
    </header>
  );
};
