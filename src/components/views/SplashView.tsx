'use client';

import React, { useEffect, useState } from 'react';

interface SplashViewProps {
  onContinue: () => void;
  autoTransitionSeconds?: number;
}

export const SplashView: React.FC<SplashViewProps> = ({
  onContinue,
  autoTransitionSeconds = 5,
}) => {
  const [secondsRemaining, setSecondsRemaining] = useState(autoTransitionSeconds);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          onContinue();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [onContinue]);

  const progressPercent =
    ((autoTransitionSeconds - secondsRemaining) / autoTransitionSeconds) * 100;

  return (
    <div
      onClick={onContinue}
      className="fixed inset-0 z-50 bg-[#FDECD2] flex flex-col items-center justify-center overflow-hidden cursor-pointer select-none touch-manipulation"
      role="button"
      tabIndex={0}
      aria-label="Welcome to Yatra. Tap anywhere to enter."
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onContinue();
      }}
    >
      {/* Full-bleed authentic poster artwork matching user design */}
      <div className="relative w-full h-full max-w-md max-h-[100dvh] flex items-center justify-center">
        <img
          src="/images/splash-full-poster.jpg"
          alt="YATRA — Plan • Travel • Remember — Your Journey Starts Here"
          className="w-full h-full object-cover sm:object-contain object-center pointer-events-none drop-shadow-sm"
          loading="eager"
        />
      </div>

      {/* Discreet 5-second progress indicator bar at the very bottom */}
      <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-[#d4a359]/25 z-10 pointer-events-none">
        <div
          className="h-full bg-gradient-to-r from-[#d4a359] via-[#0c4030] to-[#d4a359] transition-all duration-1000 ease-linear"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Subtle tap to enter hint */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
        <span className="text-[10px] font-bold text-[#0c4030]/85 tracking-wider uppercase bg-[#FDECD2]/90 backdrop-blur-xs px-3.5 py-1 rounded-full shadow-2xs border border-[#d4a359]/40">
          Tap to enter • {secondsRemaining}s
        </span>
      </div>
    </div>
  );
};
