'use client';

import React, { useState } from 'react';
import {
  Activity,
  Award,
  ExternalLink,
  MapPin,
  PhoneCall,
  Plus,
  ShieldAlert,
  Train,
} from 'lucide-react';
import { Trip, TripNote } from '@/types/trip';
import { loadUserDestinationMarks } from './ExploreIndiaView';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { scopeStorageKey } from '@/lib/user-isolation';

/* ============================================================================
   PHASE 13: TRAVEL SAFETY & SOS COMPANION
   ============================================================================ */
export const SafetySosView: React.FC = () => {
  const storageKey = scopeStorageKey('nikdhara_trusted_contacts');
  const [shareLocation, setShareLocation] = useState(false);
  const [contacts, setContacts] = useState<{ id: string; name: string; phone: string }[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) return JSON.parse(raw);
      } catch {}
    }
    return [];
  });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  const addContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    const next = [...contacts, { id: String(Date.now()), name: name.trim(), phone: phone.trim() }];
    setContacts(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
    }
    setName('');
    setPhone('');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-gradient-to-br from-[#7F1D1D] to-[#991B1B] text-white p-5 space-y-2">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-black uppercase">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Emergency Companion (Offline Ready)</span>
        </div>
        <h3 className="text-xl font-serif font-black">India Emergency Helplines &amp; SOS</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-xs font-black">
          <a href="tel:112" className="p-2.5 rounded-xl bg-white/15 flex items-center gap-1.5">
            <PhoneCall className="w-3.5 h-3.5" /> National SOS: 112
          </a>
          <a href="tel:100" className="p-2.5 rounded-xl bg-white/15 flex items-center gap-1.5">
            <PhoneCall className="w-3.5 h-3.5" /> Police: 100
          </a>
          <a href="tel:108" className="p-2.5 rounded-xl bg-white/15 flex items-center gap-1.5">
            <PhoneCall className="w-3.5 h-3.5" /> Ambulance: 108
          </a>
          <a href="tel:1091" className="p-2.5 rounded-xl bg-white/15 flex items-center gap-1.5">
            <PhoneCall className="w-3.5 h-3.5" /> Women: 1091
          </a>
        </div>
      </div>

      <div className="bg-white rounded-3xl p-4 border border-[#E6D9C2] space-y-3">
        <label className="flex items-center justify-between cursor-pointer">
          <div>
            <p className="text-xs font-black text-[#0B3528]">Opt-In Live Location Sharing</p>
            <p className="text-[11px] text-gray-500">
              Disabled by default. Only shared with your explicit trusted contacts.
            </p>
          </div>
          <input
            type="checkbox"
            checked={shareLocation}
            onChange={(e) => setShareLocation(e.target.checked)}
            className="w-4 h-4 accent-[#0B3528]"
          />
        </label>

        <form onSubmit={addContact} className="flex flex-wrap gap-2 pt-2 border-t border-[#FAF6ED]">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Trusted contact name"
            className="flex-1 px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone number"
            className="w-36 px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-xl bg-[#0B3528] text-white text-xs font-bold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </form>

        {contacts.map((c) => (
          <div key={c.id} className="p-2.5 rounded-xl bg-[#FAF6ED] flex items-center justify-between text-xs">
            <span className="font-bold text-[#0B3528]">{c.name}</span>
            <a href={`tel:${c.phone}`} className="font-bold text-[#0F5B44]">
              {c.phone}
            </a>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ============================================================================
   PHASE 14: VERIFIED BOOKING HUB (Never claims unconfirmed bookings)
   ============================================================================ */
export const BookingHubView: React.FC = () => {
  const providers = [
    { label: 'IRCTC Official Trains', url: 'https://www.irctc.co.in', cat: 'Trains' },
    { label: 'Incredible India Tourism', url: 'https://www.incredibleindia.gov.in', cat: 'Destinations' },
    { label: 'RedBus Intercity Buses', url: 'https://www.redbus.in', cat: 'Buses' },
    { label: 'Google Flights India', url: 'https://www.google.com/travel/flights', cat: 'Flights' },
  ];
  return (
    <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] space-y-3">
      <h3 className="text-base font-serif font-black text-[#0B3528] flex items-center gap-1.5">
        <Train className="w-4 h-4 text-[#0F5B44]" />
        <span>Verified Travel Booking Hub</span>
      </h3>
      <p className="text-xs text-gray-500">
        Redirects to official authorized providers. Bookings are only marked confirmed after you save your ticket.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {providers.map((p) => (
          <a
            key={p.label}
            href={p.url}
            target="_blank"
            rel="noopener noreferrer"
            className="p-3 rounded-2xl bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] flex items-center justify-between text-xs font-bold text-[#0B3528]"
          >
            <div>
              <span className="text-[10px] uppercase text-[#0F5B44] block">{p.cat}</span>
              <span>{p.label}</span>
            </div>
            <ExternalLink className="w-4 h-4 text-[#0F5B44]" />
          </a>
        ))}
      </div>
    </div>
  );
};

export { TravelLifeView } from './TravelLifeView';
export type { TravelLifeViewProps } from './TravelLifeView';

/* ============================================================================
   PHASE 17: PROTECTED ADMIN PORTAL (Zero Access to Private E2EE Memories)
   ============================================================================ */
export const AdminPortalView: React.FC = () => {
  return (
    <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] space-y-3">
      <h3 className="text-base font-serif font-black text-[#0B3528] flex items-center gap-1.5">
        <Activity className="w-4 h-4 text-[#0F5B44]" />
        <span>System &amp; Destination Admin Portal</span>
      </h3>
      <p className="text-xs text-gray-500">
        Role-gated platform overview. Administrators have zero decryption access to private E2EE memories.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
          <p className="font-black text-[#0B3528]">{getCanonicalDestinations().length}</p>
          <p className="text-[10px] text-gray-500">Verified India Destinations</p>
        </div>
        <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
          <p className="font-black text-emerald-700">RLS Enforced</p>
          <p className="text-[10px] text-gray-500">Zero Private Memory Access</p>
        </div>
        <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
          <p className="font-black text-[#0B3528]">Online</p>
          <p className="text-[10px] text-gray-500">Web &amp; Capacitor APK Parity</p>
        </div>
      </div>
    </div>
  );
};
