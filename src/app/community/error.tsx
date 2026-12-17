'use client';

import React from 'react';
import Link from 'next/link';

export default function CommunityError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="rounded-3xl border border-rose-200 bg-rose-50 text-rose-900 p-6 text-center space-y-3">
      <h2 className="text-base font-black font-serif">Something went wrong in NIKDHARA Community</h2>
      <p className="text-xs opacity-80">{error?.message || 'Unexpected error occurred.'}</p>
      <div className="flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={reset}
          className="px-4 py-2 rounded-full bg-rose-700 text-white text-xs font-bold cursor-pointer"
        >
          Try Again
        </button>
        <Link
          href="/community"
          className="px-4 py-2 rounded-full border border-rose-300 text-xs font-bold"
        >
          Back to Feed
        </Link>
      </div>
    </div>
  );
}
