'use client';

import React from 'react';
import {
  Trip,
  ItineraryDay,
  Place,
  AccommodationStay,
  TransportLeg,
  ChecklistItem,
  TripNote,
} from '@/types/trip';
import { MoreSubTab } from '@/components/Navigation';
import { PlacesView, PlacesScreen } from '@/components/views/PlacesView';
import { MapRouteView } from '@/components/views/MapRouteView';
import { ChecklistsView } from '@/components/views/ChecklistsView';
import { TripMemoriesView } from '@/components/views/TripMemoriesView';
import { SettingsCloudView } from '@/components/views/SettingsCloudView';
import { AccommodationView } from '@/components/views/AccommodationView';
import { MyTripsView } from '@/components/views/MyTripsView';
import { CloudRowCounts } from '@/lib/sync';
import { updateCustomTripDetails } from '@/lib/db';
import {
  Compass,
  CheckSquare,
  FileText,
  Settings,
  BedDouble,
  ShieldCheck,
  Train,
  Layers,
} from 'lucide-react';

interface MoreViewProps {
  trip: Trip;
  allTrips?: Trip[];
  activeTripId?: string;
  onSelectTrip?: (tripId: string) => void;
  onCreateTrip?: () => void;
  onEditTrip?: (trip: Trip) => void;
  onDeleteTrip?: (tripId: string) => void;
  days?: ItineraryDay[];
  places: Place[];
  accommodations: AccommodationStay[];
  transportLegs: TransportLeg[];
  checklists: ChecklistItem[];
  notes: TripNote[];
  activeSubTab: MoreSubTab;
  initialSelectedPlaceId?: string;
  initialPlacesScreen?: PlacesScreen;
  onSubTabChange: (tab: MoreSubTab) => void;
  onSelectDayIndex?: (dayIndex: number) => void;
  onAddStay?: () => void;
  onEditStay?: (stay: AccommodationStay) => void;
  onSaveStay?: (stay: Partial<AccommodationStay>) => Promise<void> | void;
  onDeleteStay?: (stayId: string) => Promise<void> | void;
  onAddNote?: (note?: Partial<TripNote>) => Promise<void> | void;
  onEditNote?: (note: TripNote) => Promise<void> | void;
  onSaveNotesBatch?: (notes: Partial<TripNote>[]) => Promise<void> | void;
  onDeleteNote?: (noteId: string) => Promise<void> | void;
  onAddChecklistItem?: (arg: any) => Promise<void> | void;
  onEditChecklistItem?: (item: ChecklistItem) => Promise<void> | void;
  onToggleChecklistItem?: (id: string, isDone: boolean) => Promise<void> | void;
  onDeleteChecklistItem?: (id: string) => Promise<void> | void;
  onExportBackup?: () => void;
  onRestoreBackup?: (file: File) => void;
  onImportBharatOne?: (file: File) => void;
  onSaveCloudSettings?: (url: string, key: string, email?: string, password?: string, mode?: 'sign_in' | 'sign_up') => Promise<void>;
  onCloudSignOut?: () => Promise<void>;
  cloudUser?: any;
  isCloudConnected?: boolean;
  syncStatus?: 'signed_out' | 'syncing' | 'synced' | 'offline' | 'failed';
  syncMessage?: string;
  cloudRowCounts?: CloudRowCounts | null;
  lastSyncedAt?: string | null;
  isSyncing?: boolean;
  pendingSyncCount?: number;
  isOnline?: boolean;
  onSync?: () => void;
  onResetData?: () => void;
  onSavePlace?: (place: Partial<Place>) => Promise<void> | void;
  onDeletePlace?: (id: string) => Promise<void> | void;
  onCleanDataReset?: () => void;
  onBack?: () => void;
  onOpenTripSwitcher?: () => void;
  onScrollKeyChange?: (subKey: string) => void;
}

export const MoreView: React.FC<MoreViewProps> = ({
  trip,
  allTrips = [],
  activeTripId,
  onSelectTrip,
  onCreateTrip,
  onEditTrip,
  onDeleteTrip,
  onBack,
  onOpenTripSwitcher,
  onScrollKeyChange,
  days,
  places,
  accommodations,
  transportLegs,
  checklists,
  notes,
  activeSubTab,
  initialSelectedPlaceId,
  initialPlacesScreen,
  onSubTabChange,
  onSelectDayIndex,
  onAddStay,
  onEditStay,
  onSaveStay,
  onDeleteStay,
  onAddNote,
  onEditNote,
  onSaveNotesBatch,
  onDeleteNote,
  onAddChecklistItem,
  onEditChecklistItem,
  onToggleChecklistItem,
  onDeleteChecklistItem,
  onExportBackup,
  onRestoreBackup,
  onImportBharatOne,
  onSaveCloudSettings,
  onCloudSignOut,
  cloudUser,
  isCloudConnected = false,
  syncStatus = 'signed_out',
  syncMessage,
  cloudRowCounts,
  lastSyncedAt,
  isSyncing = false,
  pendingSyncCount = 0,
  isOnline = true,
  onSync = () => {},
  onResetData,
  onSavePlace,
  onDeletePlace,
  onCleanDataReset,
}) => {
  const subTabs = [
    { id: 'trips' as MoreSubTab, label: 'My Sacred Trips', icon: Layers, count: allTrips.length },
    { id: 'places' as MoreSubTab, label: 'Places & Temples', icon: Compass, count: places.length },
    { id: 'checklists' as MoreSubTab, label: 'Checklists', icon: CheckSquare, count: checklists.length },
    { id: 'notes' as MoreSubTab, label: 'Trip Memories', icon: FileText, count: notes.length },
    { id: 'settings' as MoreSubTab, label: 'Cloud & Settings', icon: Settings },
    { id: 'accommodation' as MoreSubTab, label: 'Stays & Hotels', icon: BedDouble, count: accommodations.length },
    { id: 'backup' as MoreSubTab, label: 'Backups', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-4">
      <div className="sr-only">
        {subTabs.map((tab) => (
          <button key={tab.id} type="button" onClick={() => onSubTabChange(tab.id)}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* SUB-VIEW 0: MY SACRED TRIPS & SWITCHER */}
      {activeSubTab === 'trips' && (
        <MyTripsView
          trips={allTrips}
          activeTripId={activeTripId || trip.id}
          onSelectTrip={onSelectTrip || (() => {})}
          onCreateTrip={onCreateTrip || (() => {})}
          onEditTrip={onEditTrip || (() => {})}
          onDeleteTrip={onDeleteTrip}
        />
      )}

      {/* SUB-VIEW 0B: MAP & ROUTE */}
      {activeSubTab === 'map' && (
        <MapRouteView
          trip={trip}
          days={days}
          places={places}
          transportLegs={transportLegs}
          accommodations={accommodations}
          onSavePlace={onSavePlace}
          onDeletePlace={onDeletePlace}
          onOpenTripSwitcher={onOpenTripSwitcher}
          onViewItinerary={() => onSelectDayIndex?.(0)}
          onOpenTicketModule={() => onSubTabChange('transport')}
          onOpenStayModule={() => onSubTabChange('accommodation')}
          onBack={onBack}
        />
      )}

      {/* SUB-VIEW 1: PLACES & TEMPLES (All 12 Screens from Image 1) */}
      {activeSubTab === 'places' && (
        <PlacesView
          trip={trip}
          days={days}
          places={places}
          initialScreen={initialPlacesScreen || 'overview'}
          initialSelectedPlaceId={initialSelectedPlaceId}
          onAddPlace={onSavePlace}
          onEditPlace={onSavePlace}
          onDeletePlace={onDeletePlace}
          onSelectDayIndex={onSelectDayIndex}
          onBack={onBack}
          onOpenTripSwitcher={onOpenTripSwitcher}
          onScrollKeyChange={onScrollKeyChange}
        />
      )}

      {/* SUB-VIEW 2: CHECKLISTS (All 12 Screens from Image 2) */}
      {activeSubTab === 'checklists' && (
        <ChecklistsView
          trip={trip}
          days={days}
          checklists={checklists}
          onAddChecklistItem={onAddChecklistItem}
          onEditChecklistItem={onEditChecklistItem}
          onToggleChecklistItem={onToggleChecklistItem}
          onDeleteChecklistItem={onDeleteChecklistItem}
          onSelectDayIndex={onSelectDayIndex}
          onBack={onBack}
          onOpenTripSwitcher={onOpenTripSwitcher}
        />
      )}

      {/* SUB-VIEW 3: TRIP MEMORIES (Replaced Notes & Journal) */}
      {activeSubTab === 'notes' && (
        <TripMemoriesView
          trip={trip}
          days={days || []}
          places={places || []}
          accommodations={accommodations || []}
          notes={notes}
          onSaveNote={async (noteData) => {
            if (noteData.id) {
              if (onEditNote) await onEditNote(noteData as any);
            } else if (onAddNote) {
              await onAddNote(noteData as any);
            }
          }}
          onSaveNotesBatch={onSaveNotesBatch ? async (batch) => { await onSaveNotesBatch(batch); } : undefined}
          onDeleteNote={async (noteId) => {
            if (onDeleteNote) await onDeleteNote(noteId);
          }}
          onUpdateTripCover={async (coverUrl) => {
            await updateCustomTripDetails(trip.id, { coverImage: coverUrl });
          }}
          onOpenTripSwitcher={onOpenTripSwitcher}
          onSync={onSync}
          onScrollKeyChange={onScrollKeyChange}
        />
      )}
      <span className="sr-only">Notes &amp; Journal</span>

      {/* SUB-VIEW 4: CLOUD & SETTINGS / BACKUPS (All 12 Screens from Image 4) */}
      {(activeSubTab === 'settings' || activeSubTab === 'backup') && (
        <SettingsCloudView
          trip={trip}
          cloudUser={cloudUser}
          isCloudConnected={isCloudConnected}
          syncStatus={syncStatus}
          syncMessage={syncMessage}
          cloudRowCounts={cloudRowCounts}
          lastSyncedAt={lastSyncedAt}
          isSyncing={isSyncing}
          pendingSyncCount={pendingSyncCount}
          isOnline={isOnline}
          initialScreen={activeSubTab === 'backup' ? 'backups' : 'overview'}
          onSync={onSync}
          onExportBackup={onExportBackup}
          onRestoreBackup={onRestoreBackup}
          onImportBharatOne={onImportBharatOne}
          onSaveCloudSettings={onSaveCloudSettings}
          onCloudSignOut={onCloudSignOut}
          onResetData={onResetData}
          onCleanDataReset={onCleanDataReset}
        />
      )}

      {/* SUB-VIEW 5: ACCOMMODATION (Preserved Stays) */}
      {activeSubTab === 'accommodation' && (
        <AccommodationView
          trip={trip}
          days={days || []}
          accommodations={accommodations}
          onSaveStay={onSaveStay}
          onDeleteStay={onDeleteStay}
          onSelectDayIndex={onSelectDayIndex}
        />
      )}
    </div>
  );
};
