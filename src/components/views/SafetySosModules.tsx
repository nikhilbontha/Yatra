'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  HeartPulse,
  Hospital,
  Lock,
  MapPin,
  Navigation,
  PhoneCall,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { VERIFIED_EMERGENCY_HELPLINES } from '@/lib/travel-resources-data';
import { calculateHaversineKm } from './TravelResourcesAndTools';
import {
  loadLocationSession,
  loadMedicalCard,
  loadSosLogs,
  loadTravelCheckIns,
  loadTrustedContacts,
  recordSosEvent,
  saveLocationSession,
  saveMedicalCard,
  saveTravelCheckIns,
  saveTrustedContacts,
  TRAVEL_SAFETY_GUIDES,
  type LiveLocationSession,
  type MedicalEmergencyCard,
  type TravelCheckIn,
  type TrustedContact,
} from '@/lib/tools-sos-data';

/* ============================================================================
   1. EMERGENCY SOS CONFIRMATION MODAL
   ============================================================================ */
export const SosConfirmationModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const [contacts] = useState<TrustedContact[]>(() => loadTrustedContacts());
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    loadTrustedContacts().map((c) => c.id)
  );
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locStatus, setLocStatus] = useState<string>('Location not requested yet.');
  const [notes, setNotes] = useState('');
  const [allowMediaEvidence, setAllowMediaEvidence] = useState(false);
  const [deliveryMsg, setDeliveryMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const requestLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocStatus('Geolocation is not supported on this device.');
      return;
    }
    setLocStatus('Requesting current location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocStatus(
          `Location ready: ${pos.coords.latitude.toFixed(4)}°N, ${pos.coords.longitude.toFixed(4)}°E`
        );
      },
      () => {
        setLocStatus('Location permission denied or unavailable. You can still send SOS without coordinates.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const selectedContacts = contacts.filter((c) => selectedIds.includes(c.id));
  const mapLink = coords ? `https://maps.google.com/?q=${coords.lat},${coords.lng}` : 'Location unavailable';
  const sosBody = [
    'EMERGENCY SOS ALERT (NIKDHARA)',
    `Time: ${new Date().toLocaleString()}`,
    `Location: ${mapLink}`,
    notes.trim() ? `Note: ${notes.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const phoneList = selectedContacts.map((c) => c.phone.replace(/\s+/g, '')).join(',');
  const smsHref = `sms:${phoneList}?body=${encodeURIComponent(sosBody)}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#FFFDF8] rounded-3xl border-2 border-rose-500 shadow-2xl p-5 space-y-3.5 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-serif font-black text-rose-700 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5" />
            <span>Confirm Emergency SOS</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-rose-50 text-rose-700 flex items-center justify-center cursor-pointer"
            aria-label="Cancel SOS"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[#3b4d45]">
          Review your alert before sending. Opening SMS prepares your message—you must press <strong>Send</strong> in your device&apos;s messaging app.
        </p>

        <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2] space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#0B3528]">Location Permission</span>
            <button
              type="button"
              onClick={requestLocation}
              className="px-2.5 py-1 rounded-lg bg-[#0B3528] text-white font-bold cursor-pointer"
            >
              Get Current Location
            </button>
          </div>
          <p className="text-[11px] text-gray-600">{locStatus}</p>
        </div>

        {contacts.length > 0 ? (
          <div className="space-y-1">
            <p className="font-bold text-[#0B3528]">Select Trusted Contacts:</p>
            <div className="flex flex-wrap gap-1.5">
              {contacts.map((c) => {
                const active = selectedIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setSelectedIds((p) => (active ? p.filter((x) => x !== c.id) : [...p, c.id]))
                    }
                    className={`px-2.5 py-1 rounded-full border font-bold cursor-pointer ${
                      active ? 'bg-rose-600 text-white border-rose-600' : 'bg-white border-[#E6D9C2]'
                    }`}
                  >
                    {c.name} ({c.phone})
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2">
            No trusted contacts saved yet. You can still call 112 or open SMS to enter a number.
          </p>
        )}

        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional emergency note..."
          className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-white"
        />

        <label className="flex items-start gap-2 p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] cursor-pointer text-[11px] text-[#0B3528]">
          <input
            type="checkbox"
            checked={allowMediaEvidence}
            onChange={(e) => setAllowMediaEvidence(e.target.checked)}
            className="mt-0.5 accent-rose-600 shrink-0"
          />
          <span>
            <strong>Explicit Foreground Media Consent (Optional):</strong> Only record photo/audio when you actively trigger capture in foreground. Android may restrict background camera recording.
          </span>
        </label>

        <div className="grid grid-cols-1 gap-2 pt-1">
          <a
            href={selectedContacts.length > 0 ? smsHref : undefined}
            onClick={(e) => {
              if (selectedContacts.length === 0) {
                e.preventDefault();
                setDeliveryMsg('Select or add at least 1 trusted contact first.');
                return;
              }
              recordSosEvent({
                id: `sos-${Date.now()}`,
                triggeredAt: new Date().toISOString(),
                lat: coords?.lat,
                lng: coords?.lng,
                deliveryMethod: 'native-sms',
                status: 'prepared',
                contactCount: selectedContacts.length,
                messagePreview: sosBody,
              });
              setDeliveryMsg(
                `SMS composer opened for ${selectedContacts.length} trusted contact(s). Press Send in your SMS app to deliver.`
              );
            }}
            className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black flex items-center justify-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send SOS Alert to Trusted Contacts ({selectedContacts.length})</span>
          </a>
        </div>

        {deliveryMsg && <p className="text-rose-700 font-bold">{deliveryMsg}</p>}
      </div>
    </div>
  );
};

/* ============================================================================
   2. EMERGENCY HELPLINES
   ============================================================================ */
export const EmergencyHelplinesModule: React.FC = () => {
  const [cat, setCat] = useState('All');
  const [copied, setCopied] = useState<string | null>(null);

  const categories = ['All', 'National SOS', 'Railways', 'Police', 'Medical', 'Women & Child', 'Tourist'];
  const filtered = VERIFIED_EMERGENCY_HELPLINES.filter((h) => cat === 'All' || h.category === cat);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`px-3 py-1 rounded-full font-bold whitespace-nowrap border cursor-pointer ${
              cat === c ? 'bg-[#0B3528] text-white border-[#0B3528]' : 'bg-white border-[#E6D9C2] text-[#0B3528]'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        {filtered.map((h) => (
          <div
            key={h.id}
            className="p-3 rounded-2xl bg-white border border-[#E6D9C2] flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <p className="font-black text-[#0B3528]">{h.name}</p>
              <p className="text-[11px] text-gray-600">{h.description}</p>
              <p className="text-[9.5px] text-gray-400 mt-0.5">
                {h.source} • Verified {h.lastVerified}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={`tel:${h.number}`}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-700 text-white font-black inline-flex items-center gap-1"
              >
                <PhoneCall className="w-3 h-3" />
                <span>{h.number}</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator?.clipboard?.writeText?.(h.number);
                  setCopied(h.id);
                  setTimeout(() => setCopied(null), 1500);
                }}
                className="p-1.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] cursor-pointer"
                aria-label="Copy number"
              >
                {copied === h.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ============================================================================
   3. LIVE LOCATION SHARING & TRUSTED CONTACTS
   ============================================================================ */
export const LiveLocationAndContactsModule: React.FC = () => {
  const [contacts, setContacts] = useState<TrustedContact[]>(() => loadTrustedContacts());
  const [session, setSession] = useState<LiveLocationSession | null>(() => loadLocationSession());
  const [durationMin, setDurationMin] = useState<number>(60);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>(() =>
    loadTrustedContacts().map((c) => c.id)
  );
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('Family');
  const [locError, setLocError] = useState<string | null>(null);

  // Continuous location updates + automatic expiration while sharing session is active
  useEffect(() => {
    if (!session?.active) return;
    const expiresMs = new Date(session.expiresAt).getTime();
    if (Date.now() >= expiresMs) {
      setSession(null);
      saveLocationSession(null);
      return;
    }

    let watchId: number | null = null;
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          setSession((prev) => {
            if (!prev || !prev.active) return prev;
            const updated: LiveLocationSession = {
              ...prev,
              lastLat: pos.coords.latitude,
              lastLng: pos.coords.longitude,
              lastUpdatedAt: new Date().toISOString(),
            };
            saveLocationSession(updated);
            return updated;
          });
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 15000 }
      );
    }

    const expiryTimer = setTimeout(() => {
      setSession(null);
      saveLocationSession(null);
    }, Math.max(1000, expiresMs - Date.now()));

    return () => {
      if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
      clearTimeout(expiryTimer);
    };
  }, [session?.active, session?.expiresAt]);

  const addTrustedContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    const next: TrustedContact[] = [
      ...contacts,
      {
        id: `tc-${Date.now()}`,
        name: name.trim(),
        phone: phone.trim(),
        relationship: relation.trim() || 'Family',
      },
    ];
    setContacts(next);
    saveTrustedContacts(next);
    setSelectedContactIds((p) => [...p, next[next.length - 1].id]);
    setName('');
    setPhone('');
  };

  const startSharing = () => {
    setLocError(null);
    if (selectedContactIds.length === 0) {
      setLocError('Confirm at least 1 trusted contact before starting live location sharing.');
      return;
    }
    const now = new Date();
    const expires = new Date(now.getTime() + durationMin * 60000);

    const finalize = (lat?: number, lng?: number) => {
      const next: LiveLocationSession = {
        active: true,
        durationMinutes: durationMin,
        startedAt: now.toISOString(),
        expiresAt: expires.toISOString(),
        contactIds: selectedContactIds,
        lastLat: lat,
        lastLng: lng,
        lastUpdatedAt: now.toISOString(),
      };
      setSession(next);
      saveLocationSession(next);
    };

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => finalize(pos.coords.latitude, pos.coords.longitude),
        () => {
          setLocError('Browser location permission denied or unavailable. Sharing session requires device location.');
        },
        { enableHighAccuracy: true, timeout: 7000 }
      );
    } else {
      setLocError('Geolocation is not supported in this environment.');
    }
  };

  const stopSharing = () => {
    setSession(null);
    saveLocationSession(null);
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3">
        <h4 className="font-black text-[#0B3528] text-sm flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-rose-600" />
          <span>Share Your Live Location (Opt-In)</span>
        </h4>
        <p className="text-[11px] text-gray-600">
          Only shared when you explicitly start a session. Browser tabs update location while open; background tracking requires native Android permissions.
        </p>

        {session?.active ? (
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-black text-emerald-900">Sharing Active</span>
              <span className="text-[10.5px] text-emerald-700">
                Expires {new Date(session.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            {session.lastLat && session.lastLng && (
              <p className="text-[11px] text-emerald-800">
                Last Known: {session.lastLat.toFixed(4)}°N, {session.lastLng.toFixed(4)}°E
              </p>
            )}
            <button
              type="button"
              onClick={stopSharing}
              className="w-full py-2 rounded-xl bg-rose-600 text-white font-black cursor-pointer"
            >
              Stop Sharing Immediately
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { m: 15, label: '15 min' },
                { m: 60, label: '1 Hour' },
                { m: 360, label: '6 Hours' },
                { m: 1440, label: '24 Hours' },
              ].map((opt) => (
                <button
                  key={opt.m}
                  type="button"
                  onClick={() => setDurationMin(opt.m)}
                  className={`py-1.5 rounded-xl font-bold border cursor-pointer ${
                    durationMin === opt.m ? 'bg-[#0B3528] text-white border-[#0B3528]' : 'bg-[#FAF6ED] border-[#E6D9C2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {locError && <p className="text-rose-600 font-bold">{locError}</p>}
            <button
              type="button"
              onClick={startSharing}
              className="w-full py-2.5 rounded-xl bg-[#0B3528] text-white font-black cursor-pointer"
            >
              Start Sharing
            </button>
          </>
        )}
      </div>

      {/* Private Trusted Contacts */}
      <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-2.5">
        <h4 className="font-black text-[#0B3528] text-sm flex items-center gap-1.5">
          <UserPlus className="w-4 h-4 text-[#0F5B44]" />
          <span>Trusted Contacts (Private)</span>
        </h4>
        <form onSubmit={addTrustedContact} className="grid grid-cols-1 sm:grid-cols-4 gap-1.5">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name (e.g. Mom)"
            className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone number"
            className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
          />
          <input
            type="text"
            value={relation}
            onChange={(e) => setRelation(e.target.value)}
            placeholder="Relation"
            className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer"
          >
            + Add Contact
          </button>
        </form>

        {contacts.map((c) => (
          <div
            key={c.id}
            className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-between"
          >
            <div>
              <p className="font-black text-[#0B3528]">{c.name} ({c.relationship})</p>
              <p className="text-[10.5px] text-gray-500">{c.phone}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = contacts.filter((x) => x.id !== c.id);
                setContacts(next);
                saveTrustedContacts(next);
              }}
              className="p-1 text-rose-500 cursor-pointer"
              aria-label="Delete contact"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ============================================================================
   4. TRAVEL CHECK-IN
   ============================================================================ */
export const TravelCheckInModule: React.FC = () => {
  const [checkIns, setCheckIns] = useState<TravelCheckIn[]>(() => loadTravelCheckIns());
  const [type, setType] = useState<TravelCheckIn['type']>('Daily Check-in');
  const [time, setTime] = useState('20:00');
  const [escalation, setEscalation] = useState(false);

  const addCheckIn = () => {
    const next: TravelCheckIn[] = [
      {
        id: `chk-${Date.now()}`,
        type,
        scheduledTime: time,
        status: 'pending',
        escalationConsent: escalation,
      },
      ...checkIns,
    ];
    setCheckIns(next);
    saveTravelCheckIns(next);
  };

  return (
    <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3 text-xs">
      <h4 className="font-black text-[#0B3528] text-sm flex items-center gap-1.5">
        <Clock className="w-4 h-4 text-[#0F5B44]" />
        <span>Travel Safety Check-In</span>
      </h4>
      <p className="text-[11px] text-gray-600">
        A missed check-in sends a reminder first and never triggers an automatic emergency call.
      </p>

      <div className="grid grid-cols-2 gap-2">
        <select
          value={type}
          onChange={(e) => setType(e.target.value as TravelCheckIn['type'])}
          className="px-2.5 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
        >
          <option>Daily Check-in</option>
          <option>Reached Destination</option>
          <option>Started Journey</option>
          <option>Reached Accommodation</option>
          <option>Completed Trip</option>
        </select>
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="px-2.5 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
        />
      </div>

      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={escalation}
          onChange={(e) => setEscalation(e.target.checked)}
        />
        <span>Allow reminder escalation to selected trusted contacts if still unconfirmed</span>
      </label>

      <button
        type="button"
        onClick={addCheckIn}
        className="w-full py-2 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer"
      >
        + Schedule Check-In
      </button>

      <div className="space-y-2">
        {checkIns.map((c) => (
          <div
            key={c.id}
            className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-between gap-2"
          >
            <div>
              <p className="font-black text-[#0B3528]">{c.type} • {c.scheduledTime}</p>
              <p className="text-[10px] text-gray-500 capitalize">Status: {c.status}</p>
            </div>
            <div className="flex items-center gap-1.5">
              {c.status === 'pending' && (
                <button
                  type="button"
                  onClick={() => {
                    const next = checkIns.map((x) =>
                      x.id === c.id ? { ...x, status: 'confirmed' as const, confirmedAt: new Date().toISOString() } : x
                    );
                    setCheckIns(next);
                    saveTravelCheckIns(next);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Confirm Safe</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = checkIns.filter((x) => x.id !== c.id);
                  setCheckIns(next);
                  saveTravelCheckIns(next);
                }}
                className="p-1 text-rose-500 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ============================================================================
   5. MEDICAL EMERGENCY CARD (Private, Optional Fields)
   ============================================================================ */
export const MedicalCardModule: React.FC = () => {
  const [card, setCard] = useState<MedicalEmergencyCard>(() => loadMedicalCard());
  const [editing, setEditing] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveMedicalCard(card);
    setEditing(false);
  };

  return (
    <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <h4 className="font-black text-[#0B3528] text-sm flex items-center gap-1.5">
          <HeartPulse className="w-4 h-4 text-rose-600" />
          <span>My Medical Emergency Card</span>
        </h4>
        <span className="px-2 py-0.5 rounded-full bg-[#FAF6ED] border border-[#E6D9C2] text-[10px] font-bold text-[#0B3528] flex items-center gap-1">
          <Lock className="w-3 h-3" />
          <span>Private</span>
        </span>
      </div>

      {editing ? (
        <form onSubmit={handleSave} className="space-y-2">
          {(
            [
              ['fullName', 'Full Name (Optional)'],
              ['bloodGroup', 'Blood Group (e.g. O+)'],
              ['allergies', 'Allergies'],
              ['medicalConditions', 'Medical Conditions'],
              ['medications', 'Current Medications'],
              ['emergencyContact', 'Emergency Contact'],
              ['preferredHospital', 'Preferred Hospital'],
            ] as const
          ).map(([field, label]) => (
            <input
              key={field}
              type="text"
              value={card[field]}
              onChange={(e) => setCard({ ...card, [field]: e.target.value })}
              placeholder={label}
              className="w-full px-3 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
            />
          ))}
          <div className="flex gap-2">
            <button type="submit" className="flex-1 py-2 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer">
              Save Card
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-4 py-2 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] font-bold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-2">
          {[
            ['Blood Group', card.bloodGroup],
            ['Allergies', card.allergies],
            ['Medical Conditions', card.medicalConditions],
            ['Current Medicines', card.medications],
            ['Emergency Contact', card.emergencyContact],
            ['Preferred Hospital', card.preferredHospital],
          ].map(([label, val]) => (
            <div key={label} className="flex items-center justify-between py-1.5 border-b border-[#FAF6ED]">
              <span className="text-gray-500">{label}</span>
              <span className="font-bold text-[#0B3528]">{val || 'Not set'}</span>
            </div>
          ))}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="flex-1 py-2 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] font-bold text-[#0B3528] cursor-pointer"
            >
              Edit Card
            </button>
            <button
              type="button"
              onClick={() => typeof window !== 'undefined' && window.print()}
              className="px-4 py-2 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer"
            >
              Print / PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   6. NEARBY EMERGENCY SERVICES (Real OpenStreetMap Overpass API)
   ============================================================================ */
export const NearbyServicesModule: React.FC = () => {
  const dests = useMemo(() => getCanonicalDestinations(), []);
  const [selectedId, setSelectedId] = useState(dests[0]?.id || '');
  const [serviceType, setServiceType] = useState<'hospital' | 'police' | 'pharmacy' | 'fire_station'>('hospital');
  const [results, setResults] = useState<{ id: number; name: string; lat: number; lng: number; distKm: number }[]>([]);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const selected = dests.find((d) => d.id === selectedId) || dests[0];

  const searchNearby = async (lat: number, lng: number) => {
    setLoading(true);
    setErrMsg(null);
    try {
      const q = `[out:json][timeout:12];node["amenity"="${serviceType}"](around:15000,${lat},${lng});out 12;`;
      const res = await fetch(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('Overpass error');
      const data = await res.json();
      const elems = Array.isArray(data?.elements) ? data.elements : [];
      const mapped = elems
        .filter((el: any) => el.lat && el.lon)
        .map((el: any) => ({
          id: el.id,
          name: el.tags?.name || `${serviceType.replace('_', ' ')} (OSM)`,
          lat: Number(el.lat),
          lng: Number(el.lon),
          distKm: calculateHaversineKm(lat, lng, Number(el.lat), Number(el.lon)),
        }))
        .sort((a: any, b: any) => a.distKm - b.distKm)
        .slice(0, 8);
      setResults(mapped);
      if (mapped.length === 0) setErrMsg('No mapped services found within 15 km in OpenStreetMap.');
    } catch {
      setErrMsg('Nearby search requires internet connectivity (OpenStreetMap Overpass).');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3 text-xs">
      <h4 className="font-black text-[#0B3528] text-sm flex items-center gap-1.5">
        <Hospital className="w-4 h-4 text-rose-600" />
        <span>Nearby Emergency Services (OpenStreetMap)</span>
      </h4>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="px-2.5 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
        >
          {dests.slice(0, 150).map((d) => (
            <option key={d.id} value={d.id}>
              Near: {d.shortName || d.name} ({d.state})
            </option>
          ))}
        </select>
        <select
          value={serviceType}
          onChange={(e) => setServiceType(e.target.value as any)}
          className="px-2.5 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
        >
          <option value="hospital">Hospitals</option>
          <option value="police">Police Stations</option>
          <option value="pharmacy">Pharmacies</option>
          <option value="fire_station">Fire Stations</option>
        </select>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => selected && searchNearby(selected.coordinates.lat, selected.coordinates.lng)}
          className="flex-1 py-2 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer"
        >
          {loading ? 'Searching...' : 'Search Selected Area'}
        </button>
        <button
          type="button"
          onClick={() => {
            if (typeof navigator !== 'undefined' && navigator.geolocation) {
              navigator.geolocation.getCurrentPosition(
                (p) => searchNearby(p.coords.latitude, p.coords.longitude),
                () => setErrMsg('Location permission denied.')
              );
            }
          }}
          className="px-3 py-2 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] font-bold text-[#0B3528] flex items-center gap-1 cursor-pointer"
        >
          <Navigation className="w-3.5 h-3.5" />
          <span>Use My GPS</span>
        </button>
      </div>

      {errMsg && <p className="text-amber-800 bg-amber-50 p-2 rounded-xl border border-amber-200">{errMsg}</p>}

      <div className="space-y-1.5">
        {results.map((r) => (
          <div
            key={r.id}
            className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-between gap-2"
          >
            <div>
              <p className="font-black text-[#0B3528]">{r.name}</p>
              <p className="text-[10px] text-gray-500">~{r.distKm} km straight-line • © OpenStreetMap</p>
            </div>
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-[#0B3528] text-white font-bold inline-flex items-center gap-1"
            >
              <span>Directions</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ============================================================================
   7. TRAVEL SAFETY GUIDES
   ============================================================================ */
export const SafetyGuidesModule: React.FC = () => {
  const [search, setSearch] = useState('');
  const filtered = TRAVEL_SAFETY_GUIDES.filter((g) =>
    !search.trim()
      ? true
      : `${g.category} ${g.title} ${g.tips.join(' ')}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-3 text-xs">
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search safety guides (solo, women, night train, pilgrimage)..."
        className="w-full px-3 py-2 rounded-2xl border border-[#E6D9C2] bg-white"
      />
      <div className="space-y-2.5">
        {filtered.map((g) => (
          <div key={g.id} className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] space-y-1.5">
            <span className="text-[10px] font-black uppercase text-[#0F5B44]">{g.category}</span>
            <h4 className="font-black text-[#0B3528] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#0F5B44]" />
              <span>{g.title}</span>
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-[#3b4d45]">
              {g.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ============================================================================
   MAIN SAFETY SOS SUB-HUB (Matching Reference Image)
   ============================================================================ */
export const SafetySosHub: React.FC = () => {
  const [subView, setSubView] = useState<
    'home' | 'helplines' | 'location' | 'checkin' | 'medical' | 'nearby' | 'guides'
  >('home');
  const [sosOpen, setSosOpen] = useState(false);
  const sosLogs = loadSosLogs();

  return (
    <div className="space-y-4">
      {subView !== 'home' && (
        <button
          type="button"
          onClick={() => setSubView('home')}
          className="px-3 py-1.5 rounded-full bg-white border border-[#E6D9C2] text-xs font-bold text-[#0B3528] cursor-pointer"
        >
          ← Back to Safety SOS
        </button>
      )}

      {subView === 'home' && (
        <div className="space-y-3.5">
          {/* Stay Safe Banner */}
          <div className="rounded-3xl bg-gradient-to-br from-[#0B3528] to-[#14533C] text-white p-5 border border-[#D4AF37]/40 space-y-1">
            <h3 className="text-xl font-serif font-black">Stay Safe</h3>
            <p className="text-xs text-emerald-100">
              Get emergency help, share your location, and access verified India helplines.
            </p>
          </div>

          {/* Prominent Red EMERGENCY SOS Button */}
          <button
            type="button"
            onClick={() => setSosOpen(true)}
            className="w-full p-5 rounded-3xl bg-gradient-to-br from-[#DC2626] to-[#991B1B] hover:from-[#B91C1C] hover:to-[#7F1D1D] text-white shadow-lg flex flex-col items-center text-center gap-2 cursor-pointer transition-all"
          >
            <div className="w-12 h-12 rounded-full bg-white/20 border-2 border-white/60 flex items-center justify-center font-black text-sm">
              SOS
            </div>
            <span className="text-base font-black tracking-wide">EMERGENCY SOS</span>
            <span className="text-[11px] text-rose-100">
              Open confirmation to prepare alert with live location &amp; call 112
            </span>
          </button>

          {/* 6 Safety Module Cards */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {[
              { id: 'helplines', label: 'Helplines', icon: <PhoneCall className="w-5 h-5 text-[#0F5B44]" /> },
              { id: 'location', label: 'Live Location', icon: <MapPin className="w-5 h-5 text-rose-600" /> },
              { id: 'checkin', label: 'Travel Check-in', icon: <Clock className="w-5 h-5 text-[#0F5B44]" /> },
              { id: 'medical', label: 'Medical Card', icon: <HeartPulse className="w-5 h-5 text-rose-600" /> },
              { id: 'nearby', label: 'Nearby Services', icon: <Hospital className="w-5 h-5 text-[#0F5B44]" /> },
              { id: 'guides', label: 'Safety Guides', icon: <BookOpen className="w-5 h-5 text-[#D97706]" /> },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubView(item.id as any)}
                className="p-3.5 rounded-2xl bg-white hover:bg-[#FAF6ED] border border-[#E6D9C2] flex items-center gap-2.5 font-black text-[#0B3528] cursor-pointer shadow-2xs"
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {sosLogs.length > 0 && (
            <div className="p-3 rounded-2xl bg-white border border-[#E6D9C2] text-[11px] text-gray-600 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Last SOS prepared: {new Date(sosLogs[0].triggeredAt).toLocaleString()} ({sosLogs[0].deliveryMethod})
              </span>
            </div>
          )}
        </div>
      )}

      {subView === 'helplines' && <EmergencyHelplinesModule />}
      {subView === 'location' && <LiveLocationAndContactsModule />}
      {subView === 'checkin' && <TravelCheckInModule />}
      {subView === 'medical' && <MedicalCardModule />}
      {subView === 'nearby' && <NearbyServicesModule />}
      {subView === 'guides' && <SafetyGuidesModule />}

      <SosConfirmationModal isOpen={sosOpen} onClose={() => setSosOpen(false)} />
    </div>
  );
};
