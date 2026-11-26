'use client';

import React, { useEffect, useRef, useState } from 'react';

interface SplashViewProps {
  onContinue: () => void;
  autoTransitionSeconds?: number;
}

export const SplashView: React.FC<SplashViewProps> = ({
  onContinue,
  autoTransitionSeconds = 3,
}) => {
  const [secondsRemaining, setSecondsRemaining] = useState(autoTransitionSeconds);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const onContinueRef = useRef(onContinue);
  const hasContinuedRef = useRef(false);

  useEffect(() => {
    onContinueRef.current = onContinue;
  }, [onContinue]);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (secondsRemaining === 0 && !hasContinuedRef.current) {
      hasContinuedRef.current = true;
      onContinueRef.current();
    }
  }, [secondsRemaining]);

  const handleManualContinue = () => {
    if (!hasContinuedRef.current) {
      hasContinuedRef.current = true;
      onContinueRef.current();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 10;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * -10;
    setTilt({ x: ny, y: nx });
  };

  const progressPercent =
    ((autoTransitionSeconds - secondsRemaining) / Math.max(1, autoTransitionSeconds)) * 100;

  return (
    <div
      onClick={handleManualContinue}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setTilt({ x: 0, y: 0 })}
      className="fixed inset-0 z-50 h-[100dvh] w-full bg-[radial-gradient(ellipse_at_top,_#FFFBF2_0%,_#FAF1DE_52%,_#F2DFBE_100%)] text-[#192722] flex flex-col justify-between overflow-hidden cursor-pointer select-none touch-manipulation"
      role="button"
      tabIndex={0}
      aria-label="Welcome to NIKDHARA"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') handleManualContinue();
      }}
    >
      {/* Ambient 3D Sunlit Aura & Sacred Geometry */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[36rem] h-[36rem] rounded-full bg-[radial-gradient(circle,_rgba(245,158,11,0.22)_0%,_rgba(212,163,89,0.08)_45%,_transparent_72%)] blur-2xl animate-pulse" />
        <div className="absolute top-1/3 -left-24 w-72 h-72 rounded-full bg-emerald-600/10 blur-3xl animate-float-3d" />
        <div
          className="absolute bottom-1/4 -right-24 w-72 h-72 rounded-full bg-amber-500/15 blur-3xl animate-float-3d"
          style={{ animationDelay: '-2.2s' }}
        />

        {/* Corner Mandalas pinned to edges */}
        <img
          src="/images/mandala-left-wing.png"
          alt=""
          className="absolute -top-3 -left-3 w-32 sm:w-44 h-32 sm:h-44 object-contain opacity-30 rotate-12"
        />
        <img
          src="/images/mandala-right-wing.png"
          alt=""
          className="absolute -top-3 -right-3 w-32 sm:w-44 h-32 sm:h-44 object-contain opacity-30 -rotate-12"
        />
      </div>

      {/* Top Brand Crest (Safe-Area Aware) */}
      <header className="relative z-10 w-full pt-[max(1.25rem,env(safe-area-inset-top))] px-5 flex flex-col items-center animate-splash-rise">
        <div className="flex items-center gap-2.5">
          <svg className="w-10 h-6 text-[#0c4030]" viewBox="0 0 100 45" fill="none">
            <path
              d="M10 40 L35 15 L50 28 L72 8 L95 40 Z"
              stroke="#0c4030"
              strokeWidth="4"
              fill="none"
            />
            <path d="M72 8 L72 2" stroke="#d97706" strokeWidth="3" />
            <path d="M72 2 Q78 4 82 2 Q78 8 72 7 Z" fill="#ea580c" />
          </svg>
          <span className="text-3xl sm:text-4xl font-black text-[#0c4030] tracking-[0.14em] font-serif leading-none">
            NIKDHARA
          </span>
        </div>
        <div className="flex items-center gap-2 mt-1.5">
          <span className="w-8 h-[1.5px] bg-gradient-to-r from-transparent to-[#d4a359]" />
          <span className="text-xs leading-none">🪷</span>
          <span className="w-8 h-[1.5px] bg-gradient-to-l from-transparent to-[#d4a359]" />
        </div>
        <p className="text-[10.5px] sm:text-xs font-bold text-[#4b6057] tracking-[0.12em] uppercase mt-1 text-center">
          The Journey Through Every Landscape of Bharat
        </p>
      </header>

      {/* Center 3D Interactive Sacred Stage */}
      <main className="relative z-10 flex-1 w-full flex flex-col items-center justify-center px-4 sm:px-6 py-2 min-h-0">
        <div
          className="relative w-full max-w-[360px] sm:max-w-[420px] perspective-1000 transition-transform duration-300 ease-out"
          style={{
            transform: `perspective(1100px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
          }}
        >
          {/* Rotating Golden Halo Ring Behind 3D Card */}
          <div className="absolute -inset-4 rounded-[2.5rem] border border-dashed border-[#d4a359]/40 animate-orbit-slow pointer-events-none" />

          {/* 3D Floating Hero Frame */}
          <div className="relative rounded-[2rem] overflow-hidden border-2 border-white/90 shadow-[0_24px_60px_-14px_rgba(12,64,48,0.34),0_8px_24px_-6px_rgba(180,123,24,0.22)] bg-[#143d30] animate-tilt-3d aspect-[4/3] sm:aspect-[16/11]">
            <img
              src="/images/temple-hero.jpg"
              alt="Sacred Indian Temple Pilgrimage"
              className="w-full h-full object-cover object-center scale-105"
              loading="eager"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#09291f]/80 via-[#09291f]/15 to-transparent" />

            {/* Floating 3D Depth Pills inside Stage */}
            <div
              className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-md border border-white text-[10px] font-extrabold text-[#0c4030] shadow-md flex items-center gap-1"
              style={{ transform: 'translateZ(24px)' }}
            >
              <span>🕉</span>
              <span>Sacred India</span>
            </div>
            <div
              className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-[#0c4030]/90 backdrop-blur-md border border-emerald-400/30 text-[10px] font-bold text-amber-200 shadow-md flex items-center gap-1"
              style={{ transform: 'translateZ(24px)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Offline + Cloud</span>
            </div>

            {/* Bottom Caption Strip on Hero Card */}
            <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2 text-white">
              <div className="px-3 py-1.5 rounded-2xl bg-black/35 backdrop-blur-md border border-white/20">
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  NIKDHARA Travel Companion
                </p>
                <p className="text-xs font-extrabold leading-tight">
                  Itinerary • Budget • Tickets • Vault
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Hero Headline & Subtitle */}
        <div
          className="mt-5 sm:mt-6 text-center max-w-sm sm:max-w-md px-2 animate-splash-rise"
          style={{ animationDelay: '0.12s' }}
        >
          <h1 className="text-3xl sm:text-4xl font-black text-[#0c4030] font-serif leading-[1.12] tracking-tight">
            <span className="sr-only">Your Journey Starts Here</span>
            <span aria-hidden="true">
              Your Journey
              <span className="block text-[#9a6312]">Starts Here</span>
            </span>
          </h1>
          <div className="flex items-center justify-center gap-2 my-2.5">
            <span className="w-10 h-[1.5px] bg-[#d4a359]/60" />
            <span className="text-xs">🪷</span>
            <span className="w-10 h-[1.5px] bg-[#d4a359]/60" />
          </div>
          <p className="text-xs sm:text-sm font-medium text-[#3b4d45] leading-relaxed">
            Plan your journeys, explore India, manage your trips and keep all your travel memories in one place.
          </p>
        </div>
      </main>

      {/* Bottom Full-Bleed Temple Silhouette & Discreet 3s Progress Bar */}
      <footer className="relative z-10 w-full pointer-events-none">
        <div className="w-full h-14 sm:h-20 overflow-hidden opacity-85">
          <img
            src="/images/temple-silhouette-clean.png"
            alt=""
            className="w-full h-full object-cover object-bottom"
          />
        </div>
        <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-[#d4a359]/25">
          <div
            className="h-full bg-gradient-to-r from-[#d4a359] via-[#0c4030] to-[#d4a359] transition-all duration-1000 ease-linear"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </footer>
    </div>
  );
};
