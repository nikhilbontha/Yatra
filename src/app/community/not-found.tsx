import React from 'react';
import Link from 'next/link';

export default function CommunityNotFound() {
  return (
    <div className="rounded-3xl border border-[#E2D5BD] bg-white p-8 text-center space-y-3">
      <h2 className="text-base font-black font-serif text-[#0B3528]">Page not found</h2>
      <p className="text-xs text-[#556960]">
        The community page or post you requested does not exist or is private.
      </p>
      <Link
        href="/community"
        className="inline-block px-4 py-2 rounded-full bg-[#0F5B44] text-white text-xs font-bold"
      >
        Return to NIKDHARA Community
      </Link>
    </div>
  );
}
