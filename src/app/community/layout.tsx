'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bell,
  Compass,
  Film,
  Home,
  LogOut,
  Map,
  MessageCircle,
  Moon,
  PlusSquare,
  Settings,
  Shield,
  Sun,
  User,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { recordDeviceLogout } from '@/lib/device-sessions';
import { CommunityThemeProvider } from '@/components/community/CommunityThemeContext';

export default function CommunityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '/community';
  const [darkMode, setDarkMode] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('nikdhara_community_theme');
      if (saved === 'dark') setDarkMode(true);
    } catch {}
    const sb = getSupabaseClient();
    if (sb) {
      sb.auth.getUser().then(({ data }) => {
        setUserEmail(data?.user?.email || null);
        setUserId(data?.user?.id || null);
      }).catch(() => {});
      const { data: sub } = sb.auth.onAuthStateChange((_ev, sess) => {
        setUserEmail(sess?.user?.email || null);
        setUserId(sess?.user?.id || null);
      });
      return () => sub.subscription.unsubscribe();
    }
  }, []);

  const handleSignOut = async (scope: 'local' | 'global') => {
    const sb = getSupabaseClient();
    if (!sb) return;
    if (userId) {
      await recordDeviceLogout(userId).catch(() => {});
    }
    await sb.auth.signOut({ scope }).catch(() => {});
  };

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('nikdhara_community_theme', next ? 'dark' : 'light');
      } catch {}
      return next;
    });
  };

  const navItems = [
    { href: '/community', label: 'Home', Icon: Home },
    { href: '/community/explore', label: 'Explore', Icon: Compass },
    { href: '/community/create', label: 'Create', Icon: PlusSquare },
    { href: '/community/reels', label: 'Reels', Icon: Film },
    { href: '/community/inbox', label: 'Inbox', Icon: MessageCircle },
    { href: '/community/profile', label: 'Profile', Icon: User },
  ];

  const mobileBottomItems = [
    { href: '/community', label: 'Home', Icon: Home },
    { href: '/community/explore', label: 'Explore', Icon: Compass },
    { href: '/community/create', label: 'Create', Icon: PlusSquare },
    { href: '/', label: 'Trips', Icon: Map },
    { href: '/community/profile', label: 'Profile', Icon: User },
  ];

  return (
    <CommunityThemeProvider value={{ darkMode, toggleTheme }}>
      <div
        data-community-theme={darkMode ? 'dark' : 'light'}
        className={`min-h-screen transition-colors ${
          darkMode
            ? 'bg-[#091512] text-[#F5EFE2]'
            : 'bg-[#FAF5EA] text-[#0B3528]'
        }`}
      >
      {/* Mobile Top Bar */}
      <header
        className={`lg:hidden sticky top-0 z-30 border-b backdrop-blur-md px-3.5 py-2.5 flex items-center justify-between ${
          darkMode
            ? 'bg-[#0D1F1A]/95 border-[#1E3B32]'
            : 'bg-[#FAF5EA]/95 border-[#E2D5BD]'
        }`}
      >
        <Link href="/community" className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-gradient-to-tr from-[#FF6B6B] to-[#8B5CF6] text-white font-black text-xs flex items-center justify-center shadow-xs">
            N
          </span>
          <span className="font-serif font-black text-sm tracking-wide">
            NIKDHARA <span className="text-[11px] font-bold opacity-75">Community</span>
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/community/reels"
            aria-label="Reels"
            className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
          >
            <Film className="w-4.5 h-4.5" />
          </Link>
          <Link
            href="/community/notifications"
            aria-label="Notifications"
            className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
          >
            <Bell className="w-4.5 h-4.5" />
          </Link>
          <Link
            href="/community/inbox"
            aria-label="Inbox"
            className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
          >
            <MessageCircle className="w-4.5 h-4.5" />
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Desktop 3-Column + Mobile Center Shell */}
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 px-3 sm:px-6 pb-28 lg:pb-8 pt-4">
        {/* Left Sidebar (Desktop) */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-2 sticky top-6 self-start">
          <Link href="/community" className="flex items-center gap-2.5 px-3 py-2 mb-2">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#FF6B6B] to-[#8B5CF6] text-white font-black text-sm flex items-center justify-center shadow-sm">
              N
            </span>
            <div>
              <p className="font-serif font-black text-base leading-none">NIKDHARA</p>
              <p className="text-[10px] font-bold opacity-70 mt-0.5">Traveller Community</p>
            </div>
          </Link>

          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-bold transition-colors ${
                  active
                    ? 'bg-[#0F5B44] text-white shadow-xs'
                    : darkMode
                      ? 'hover:bg-[#132923] text-[#E8E2D4]'
                      : 'hover:bg-[#EFE7D6] text-[#0B3528]'
                }`}
              >
                <item.Icon className="w-4.5 h-4.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <Link
            href="/"
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-bold ${
              darkMode ? 'hover:bg-[#132923]' : 'hover:bg-[#EFE7D6]'
            }`}
          >
            <Map className="w-4.5 h-4.5" />
            <span>My Trips &amp; Planner</span>
          </Link>

          <Link
            href="/community/settings"
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-bold ${
              darkMode ? 'hover:bg-[#132923]' : 'hover:bg-[#EFE7D6]'
            }`}
          >
            <Settings className="w-4.5 h-4.5" />
            <span>Settings &amp; Privacy</span>
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-bold cursor-pointer ${
              darkMode ? 'hover:bg-[#132923]' : 'hover:bg-[#EFE7D6]'
            }`}
          >
            {darkMode ? <Sun className="w-4.5 h-4.5 text-amber-300" /> : <Moon className="w-4.5 h-4.5" />}
            <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </aside>

        {/* Centre Feed */}
        <main className="lg:col-span-6 min-w-0">{children}</main>

        {/* Right Column (Desktop) */}
        <aside className="hidden lg:block lg:col-span-3 space-y-4 sticky top-6 self-start">
          <div
            className={`rounded-2xl border p-4 space-y-2 ${
              darkMode ? 'bg-[#0F231E] border-[#1E3B32]' : 'bg-[#FFFDF9] border-[#E2D5BD]'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-black">
              <Shield className="w-4 h-4 text-[#167946]" />
              <span>Account Status</span>
            </div>
            <p className="text-xs opacity-80">
              {userEmail ? `Signed in as ${userEmail}` : 'Sign in with Email or Google to post and connect.'}
            </p>
            {userEmail && (
              <div className="pt-2 space-y-1.5">
                <button
                  type="button"
                  onClick={() => void handleSignOut('local')}
                  className="w-full py-1.5 px-3 rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut('global')}
                  className="w-full py-1.5 px-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                >
                  Sign Out All Devices
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Community Navigation"
        className={`lg:hidden fixed bottom-0 inset-x-0 z-30 border-t px-2 py-2 flex items-center justify-around ${
          darkMode
            ? 'bg-[#0D1F1A]/95 border-[#1E3B32]'
            : 'bg-[#FAF5EA]/95 border-[#E2D5BD]'
        } backdrop-blur-md`}
      >
        {mobileBottomItems.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-bold ${
                active ? 'text-[#0F5B44] dark:text-amber-300' : 'opacity-75'
              }`}
            >
              <item.Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
    </CommunityThemeProvider>
  );
}
