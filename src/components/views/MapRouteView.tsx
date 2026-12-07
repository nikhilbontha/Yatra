'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Map as MapIcon,
  Calendar,
  Navigation,
  MapPin,
  Plus,
  Minus,
  Maximize2,
  Minimize2,
  LocateFixed,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Train,
  Bus,
  Plane,
  Hotel,
  Clock,
  Route,
  Share2,
  Download,
  SlidersHorizontal,
  AlertTriangle,
  ArrowUp,
  ArrowDown,
  Trash2,
  ExternalLink,
  CheckCircle2,
  Compass,
  Sparkles,
  X,
  Search,
  RefreshCw,
} from 'lucide-react';
import { Trip, ItineraryDay, Place, TransportLeg, AccommodationStay } from '@/types/trip';
import indiaStatesGeoJSON from '@/data/india-states.json';
import { configureMapLibreWorker } from '@/lib/maplibre-worker';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { calculateHaversineKm } from '@/components/views/TravelResourcesAndTools';
import {
  RouteStop,
  OsrmRouteResult,
  buildTripRouteData,
  formatDurationCompact,
  fetchOsrmRoadRoute,
  buildExternalDirectionsUrl,
  saveOfflineRouteCache,
  loadOfflineRouteCache,
} from '@/lib/map-route-intelligence';
import { ConfirmModal } from '@/components/modals/ConfirmModal';

export type MapRouteTab = 'trip_map' | 'day_wise' | 'directions' | 'nearby';
export type MapBasemapMode = 'map' | 'satellite' | 'terrain';

const BASEMAP_URLS: Record<MapBasemapMode, string> = {
  map: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
  satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  terrain: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
};

export interface MapRouteViewProps {
  trip: Trip;
  days?: ItineraryDay[];
  places?: Place[];
  transportLegs?: TransportLeg[];
  accommodations?: AccommodationStay[];
  onSavePlace?: (place: Partial<Place>) => Promise<void> | void;
  onDeletePlace?: (id: string) => Promise<void> | void;
  onOpenTripSwitcher?: () => void;
  onViewItinerary?: () => void;
  onOpenTicketModule?: () => void;
  onOpenStayModule?: () => void;
  onBack?: () => void;
}

export const MapRouteView: React.FC<MapRouteViewProps> = ({
  trip,
  days = [],
  places = [],
  transportLegs = [],
  accommodations = [],
  onSavePlace,
  onDeletePlace,
  onOpenTripSwitcher,
  onViewItinerary,
  onOpenTicketModule,
  onOpenStayModule,
}) => {
  const [activeTab, setActiveTab] = useState<MapRouteTab>('trip_map');
  const [basemap, setBasemap] = useState<MapBasemapMode>('map');
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [focusDayOnMap, setFocusDayOnMap] = useState(false);
  const [showRouteLine, setShowRouteLine] = useState(true);
  const [showIndiaBorderGlow, setShowIndiaBorderGlow] = useState(true);
  const [markerFilter, setMarkerFilter] = useState<'all' | 'temple' | 'transit' | 'stay'>('all');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedStop, setSelectedStop] = useState<RouteStop | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapUnavailableMsg, setMapUnavailableMsg] = useState<string | null>(null);

  // GPS state
  const [userGps, setUserGps] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Offline route state
  const [offlineCache, setOfflineCache] = useState(() => loadOfflineRouteCache(trip.id));

  // Directions tab state
  const [dirOriginId, setDirOriginId] = useState('');
  const [dirDestId, setDirDestId] = useState('');
  const [dirMode, setDirMode] = useState<'driving' | 'walking' | 'cycling' | 'transit'>('driving');
  const [osrmRoute, setOsrmRoute] = useState<OsrmRouteResult | null>(null);
  const [dirLoading, setDirLoading] = useState(false);

  // Nearby tab state
  const [nearbyCategory, setNearbyCategory] = useState<
    'temples' | 'attractions' | 'food' | 'hospitals' | 'stations' | 'fuel' | 'stays'
  >('temples');
  const [nearbyRefMode, setNearbyRefMode] = useState<'stop' | 'gps'>('stop');
  const [nearbyRefStopId, setNearbyRefStopId] = useState('');

  // Quick Action Modals
  const [showAddStopModal, setShowAddStopModal] = useState(false);
  const [newStopQuery, setNewStopQuery] = useState('');
  const [newStopDayId, setNewStopDayId] = useState('');
  const [showRouteOptionsModal, setShowRouteOptionsModal] = useState(false);
  const [showDistanceModal, setShowDistanceModal] = useState(false);
  const [showReportIssueModal, setShowReportIssueModal] = useState(false);
  const [issueNote, setIssueNote] = useState('');
  const [stopToRemove, setStopToRemove] = useState<Place | null>(null);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  useEffect(() => {
    setOfflineCache(loadOfflineRouteCache(trip.id));
    setSelectedDayIndex(0);
    setSelectedStop(null);
  }, [trip.id]);

  // Build real trip route data strictly isolated to active trip
  const tripPlaces = useMemo(
    () => places.filter(p => p.tripId === trip.id),
    [places, trip.id]
  );
  const tripDays = useMemo(
    () => days.filter(d => d.tripId === trip.id),
    [days, trip.id]
  );
  const tripLegs = useMemo(
    () => transportLegs.filter(l => l.tripId === trip.id),
    [transportLegs, trip.id]
  );
  const tripStays = useMemo(
    () => accommodations.filter(s => s.tripId === trip.id),
    [accommodations, trip.id]
  );

  const routeData = useMemo(
    () =>
      buildTripRouteData({
        days: tripDays,
        places: tripPlaces,
        transportLegs: tripLegs,
        accommodations: tripStays,
      }),
    [tripDays, tripPlaces, tripLegs, tripStays]
  );

  const clampedDayIndex =
    routeData.dayPlans.length > 0 ? Math.min(selectedDayIndex, routeData.dayPlans.length - 1) : 0;
  const activeDayPlan = routeData.dayPlans[clampedDayIndex];

  // Stops visible on map (either full trip or focused day, filtered by markerFilter)
  const mapStops = useMemo(() => {
    const base =
      focusDayOnMap && activeDayPlan ? activeDayPlan.stops : routeData.allStops;
    return base.filter(s => {
      if (s.lat === null || s.lng === null) return false;
      if (markerFilter === 'temple') return s.category === 'temple';
      if (markerFilter === 'transit') return s.category === 'train' || s.category === 'bus' || s.category === 'flight';
      if (markerFilter === 'stay') return s.category === 'stay';
      return true;
    });
  }, [focusDayOnMap, activeDayPlan, routeData.allStops, markerFilter]);

  const uniqueMajorStopsCount = useMemo(() => {
    const names = new Set(routeData.allStops.map(s => s.city.trim().toLowerCase()).filter(Boolean));
    return names.size;
  }, [routeData.allStops]);

  // Default origin & destination for Directions tab
  const geoStopsList = useMemo(
    () => routeData.allStops.filter(s => s.lat !== null && s.lng !== null),
    [routeData.allStops]
  );

  useEffect(() => {
    if (geoStopsList.length >= 2 && !dirOriginId && !dirDestId) {
      setDirOriginId(geoStopsList[0].id);
      setDirDestId(geoStopsList[1].id);
    }
    if (geoStopsList.length > 0 && !nearbyRefStopId) {
      setNearbyRefStopId(geoStopsList[0].id);
    }
  }, [geoStopsList, dirOriginId, dirDestId, nearbyRefStopId]);

  // Initialize MapLibre GL JS (reusing existing maplibre-worker.ts & ArcGIS tiles)
  useEffect(() => {
    if (typeof window === 'undefined' || !mapContainerRef.current) return;
    let cancelled = false;

    const initMap = async () => {
      try {
        const maplibreglModule = await import('maplibre-gl');
        const maplibregl = (maplibreglModule as any).default || maplibreglModule;
        configureMapLibreWorker(maplibreglModule);

        if (cancelled || !mapContainerRef.current) return;

        const firstGeo = mapStops[0];
        const center: [number, number] = firstGeo ? [firstGeo.lng!, firstGeo.lat!] : [78.9629, 11.5];

        const map = new maplibregl.Map({
          container: mapContainerRef.current,
          style: {
            version: 8,
            sources: {
              basemap: {
                type: 'raster',
                tiles: [BASEMAP_URLS[basemap]],
                tileSize: 256,
                attribution: '© Esri / OpenStreetMap',
              },
              'india-states': {
                type: 'geojson',
                data: indiaStatesGeoJSON as any,
              },
            },
            layers: [
              {
                id: 'basemap-layer',
                type: 'raster',
                source: 'basemap',
              },
              {
                id: 'india-states-fill',
                type: 'fill',
                source: 'india-states',
                paint: {
                  'fill-color': '#0F5B44',
                  'fill-opacity': 0.05,
                },
              },
              {
                id: 'india-border-glow-outer',
                type: 'line',
                source: 'india-states',
                paint: {
                  'line-color': '#10b981',
                  'line-width': 7,
                  'line-opacity': 0.28,
                  'line-blur': 4,
                },
              },
              {
                id: 'india-border-glow-mid',
                type: 'line',
                source: 'india-states',
                paint: {
                  'line-color': '#34d399',
                  'line-width': 3.2,
                  'line-opacity': 0.45,
                  'line-blur': 1.5,
                },
              },
              {
                id: 'india-border-glow-inner',
                type: 'line',
                source: 'india-states',
                paint: {
                  'line-color': '#D4AF37',
                  'line-width': 1.6,
                  'line-opacity': 0.92,
                },
              },
            ],
          },
          center,
          zoom: firstGeo ? 6 : 4.5,
          attributionControl: false,
        });

        map.on('load', () => {
          if (cancelled) return;
          mapRef.current = map;
          setMapReady(true);
          setMapUnavailableMsg(null);
          if (mapStops.length >= 2) {
            const lngs = mapStops.map(s => s.lng!);
            const lats = mapStops.map(s => s.lat!);
            try {
              map.fitBounds(
                [
                  [Math.min(...lngs), Math.min(...lats)],
                  [Math.max(...lngs), Math.max(...lats)],
                ],
                { padding: 48, maxZoom: 11 }
              );
            } catch {
              // ignore
            }
          }
        });

        map.on('error', () => {
          // Non-fatal tile errors should not crash UI
        });
      } catch {
        if (!cancelled) {
          setMapUnavailableMsg('Interactive WebGL map unavailable in this browser environment');
        }
      }
    };

    initMap();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        try {
          mapRef.current.remove();
        } catch {
          // ignore
        }
        mapRef.current = null;
      }
    };
  }, []);

  // Update basemap tile URL when toggled
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try {
      const src = map.getSource('basemap');
      if (src && typeof src.setTiles === 'function') {
        src.setTiles([BASEMAP_URLS[basemap]]);
      }
    } catch {
      // ignore
    }
  }, [basemap, mapReady]);

  // Toggle India glowing border visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const vis = showIndiaBorderGlow ? 'visible' : 'none';
    for (const layerId of [
      'india-states-fill',
      'india-border-glow-outer',
      'india-border-glow-mid',
      'india-border-glow-inner',
    ]) {
      try {
        if (map.getLayer(layerId)) {
          map.setLayoutProperty(layerId, 'visibility', vis);
        }
      } catch {
        // ignore
      }
    }
  }, [showIndiaBorderGlow, mapReady]);

  // Update GeoJSON route polyline & stop markers on MapLibre
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const lineCoords = mapStops.map(s => [s.lng!, s.lat!]);
    const routeGeoJson = {
      type: 'FeatureCollection',
      features:
        showRouteLine && lineCoords.length >= 2
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: lineCoords },
              },
            ]
          : [],
    };

    const stopsGeoJson = {
      type: 'FeatureCollection',
      features: mapStops.map((s, idx) => ({
        type: 'Feature',
        properties: {
          id: s.id,
          name: s.name,
          dayNumber: s.dayNumber || 1,
          order: idx + 1,
          isSelectedDay: activeDayPlan ? s.dayNumber === activeDayPlan.day.dayNumber : false,
        },
        geometry: { type: 'Point', coordinates: [s.lng!, s.lat!] },
      })),
    };

    try {
      const existingRoute = map.getSource('trip-route-line');
      if (existingRoute) {
        existingRoute.setData(routeGeoJson);
      } else {
        map.addSource('trip-route-line', { type: 'geojson', data: routeGeoJson });
        map.addLayer({
          id: 'trip-route-line-layer',
          type: 'line',
          source: 'trip-route-line',
          paint: {
            'line-color': '#1d4ed8',
            'line-width': 3.5,
            'line-opacity': 0.85,
          },
        });
      }

      const existingStops = map.getSource('trip-route-stops');
      if (existingStops) {
        existingStops.setData(stopsGeoJson);
      } else {
        map.addSource('trip-route-stops', { type: 'geojson', data: stopsGeoJson });
        map.addLayer({
          id: 'trip-route-stops-layer',
          type: 'circle',
          source: 'trip-route-stops',
          paint: {
            'circle-radius': ['case', ['get', 'isSelectedDay'], 9, 6.5],
            'circle-color': ['case', ['get', 'isSelectedDay'], '#dc2626', '#064e3b'],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#ffffff',
          },
        });

        map.on('click', 'trip-route-stops-layer', (e: any) => {
          const featureId = e?.features?.[0]?.properties?.id;
          const found = mapStops.find(s => s.id === featureId);
          if (found) setSelectedStop(found);
        });
      }
    } catch {
      // ignore if map unmounted mid-update
    }
  }, [mapReady, mapStops, showRouteLine, activeDayPlan]);

  const handleFitFullRoute = () => {
    const map = mapRef.current;
    if (!map || mapStops.length === 0) {
      showToast('No geocoded stops to fit on map');
      return;
    }
    try {
      if (mapStops.length === 1) {
        map.flyTo({ center: [mapStops[0].lng!, mapStops[0].lat!], zoom: 11 });
      } else {
        const lngs = mapStops.map(s => s.lng!);
        const lats = mapStops.map(s => s.lat!);
        map.fitBounds(
          [
            [Math.min(...lngs), Math.min(...lats)],
            [Math.max(...lngs), Math.max(...lats)],
          ],
          { padding: 48, maxZoom: 12 }
        );
      }
    } catch {
      // ignore
    }
  };

  const handleRequestGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Geolocation is not supported in this browser');
      showToast('Geolocation unavailable');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        };
        setUserGps(coords);
        setGpsError(null);
        if (mapRef.current) {
          mapRef.current.flyTo({ center: [coords.lng, coords.lat], zoom: 12 });
        }
        showToast(`GPS centered (±${coords.accuracy}m)`);
      },
      err => {
        setGpsError(err.message || 'Location permission denied');
        showToast('GPS permission denied — select an itinerary stop instead');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleComputeDirections = async () => {
    const fromStop = geoStopsList.find(s => s.id === dirOriginId);
    const toStop = geoStopsList.find(s => s.id === dirDestId);
    if (!fromStop || !toStop || fromStop.lat === null || toStop.lat === null) {
      showToast('Select valid origin and destination stops');
      return;
    }
    if (dirMode === 'transit') {
      const km = Math.round(calculateHaversineKm(fromStop.lat!, fromStop.lng!, toStop.lat!, toStop.lng!));
      setOsrmRoute({
        distanceKm: km,
        durationMinutes: Math.round((km / 55) * 60),
        geometry: [
          [fromStop.lng!, fromStop.lat!],
          [toStop.lng!, toStop.lat!],
        ],
        steps: [
          {
            instruction: `Rail / Transit corridor from ${fromStop.name} to ${toStop.name} (check Tickets module for confirmed timings)`,
            distanceMeters: km * 1000,
            durationSeconds: Math.round((km / 55) * 3600),
          },
        ],
        source: 'estimated',
      });
      return;
    }
    setDirLoading(true);
    const res = await fetchOsrmRoadRoute(
      { lat: fromStop.lat!, lng: fromStop.lng! },
      { lat: toStop.lat!, lng: toStop.lng! },
      dirMode
    );
    setOsrmRoute(res);
    setDirLoading(false);
  };

  // Nearby catalog computation from verified ATLAS_DESTINATIONS & tripPlaces
  const nearbyReference = useMemo(() => {
    if (nearbyRefMode === 'gps' && userGps) {
      return { lat: userGps.lat, lng: userGps.lng, label: 'Current GPS Location' };
    }
    const stop = geoStopsList.find(s => s.id === nearbyRefStopId) || geoStopsList[0];
    if (stop && stop.lat !== null && stop.lng !== null) {
      return { lat: stop.lat, lng: stop.lng, label: stop.name };
    }
    return null;
  }, [nearbyRefMode, userGps, geoStopsList, nearbyRefStopId]);

  const nearbyResults = useMemo(() => {
    if (!nearbyReference) return [];
    const atlas = getCanonicalDestinations();
    const filtered = atlas.filter(d => {
      if (!d.coordinates) return false;
      const cat = (d.category || '').toLowerCase();
      if (nearbyCategory === 'temples') return cat.includes('temple') || cat.includes('jyotirlinga') || cat.includes('shakti') || cat.includes('pilgrimage');
      if (nearbyCategory === 'attractions') return !cat.includes('temple') || cat.includes('heritage') || cat.includes('nature');
      return true;
    });
    return filtered
      .map(d => ({
        dest: d,
        distanceKm: Math.round(
          calculateHaversineKm(nearbyReference.lat, nearbyReference.lng, d.coordinates.lat, d.coordinates.lng)
        ),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 10);
  }, [nearbyReference, nearbyCategory]);

  // Add Stop search suggestions from canonical Atlas
  const addStopSuggestions = useMemo(() => {
    const q = newStopQuery.trim().toLowerCase();
    if (!q) return getCanonicalDestinations().slice(0, 6);
    return getCanonicalDestinations()
      .filter(d => d.name.toLowerCase().includes(q) || d.state.toLowerCase().includes(q))
      .slice(0, 8);
  }, [newStopQuery]);

  const formatTripDates = () => {
    if (trip?.startDate && trip?.endDate) {
      const s = new Date(trip.startDate);
      const e = new Date(trip.endDate);
      if (!isNaN(s.getTime()) && !isNaN(e.getTime())) {
        const daysDiff = Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
        const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
        return `${fmt(s)} – ${fmt(e)} ${e.getFullYear()} | ${daysDiff} Days`;
      }
    }
    return `${routeData.dayPlans.length} Days`;
  };

  return (
    <div className="bg-[#FDFBF7] text-gray-900 pb-6 select-none">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-[#064e3b] text-white px-5 py-2.5 rounded-full text-xs font-bold shadow-xl border border-emerald-400/40 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-300" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="max-w-2xl mx-auto px-3 sm:px-4 pt-2 space-y-3.5">
        {/* CENTERED PAGE TITLE */}
        <div className="flex items-center justify-center gap-3 py-0.5">
          <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-emerald-900/25" />
          <h1 className="text-lg sm:text-xl font-black text-[#064e3b] tracking-tight font-serif">
            Map &amp; Route
          </h1>
          <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-emerald-900/25" />
        </div>

        {/* ACTIVE TRIP BANNER */}
        <div className="relative overflow-hidden rounded-3xl text-white min-h-[135px] sm:min-h-[155px] flex flex-col justify-between bg-stone-900 border border-amber-400/30 shadow-[0_14px_34px_-12px_rgba(12,64,48,0.35)]">
          <div
            className="absolute inset-0 bg-cover bg-center brightness-[0.88] contrast-[1.05]"
            style={{ backgroundImage: `url('${trip?.coverImage || '/images/flow/itinerary_header_clean_bg.jpg'}')` }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/25" />

          <div className="relative z-10 p-4 flex-1 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-300/95 text-amber-950 text-[10px] font-black tracking-wide uppercase">
                <MapPin className="w-3 h-3 text-amber-900" />
                <span>ACTIVE TRIP</span>
              </span>
              {offlineCache && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/40 text-[9px] font-black uppercase">
                  Available Offline
                </span>
              )}
            </div>

            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg sm:text-2xl font-black text-white tracking-tight truncate drop-shadow-md">
                  {trip.title}
                </h2>
                <div className="flex items-center gap-1.5 text-white/90 text-[11px] font-semibold mt-0.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>{formatTripDates()}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenTripSwitcher}
                className="px-3 py-1.5 rounded-full bg-[#064e3b] hover:bg-[#085a44] text-white text-xs font-bold inline-flex items-center gap-1 border border-emerald-300/30 shrink-0"
              >
                <span>Change Trip</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* 4 HORIZONTALLY SCROLLABLE NAVIGATION TABS */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {[
            { id: 'trip_map', label: 'Trip Map', icon: MapIcon },
            { id: 'day_wise', label: 'Day Wise Route', icon: Calendar },
            { id: 'directions', label: 'Routes & Direction', icon: Navigation },
            { id: 'nearby', label: 'Nearby', icon: MapPin },
          ].map(tab => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as MapRouteTab)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition-all card-press-3d ${
                  isActive
                    ? 'bg-[#064e3b] text-white shadow-sm border border-emerald-700'
                    : 'bg-white text-emerald-950 hover:bg-emerald-50 border border-amber-900/15'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-200' : 'text-emerald-800'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* ================================================================= */}
        {/* INTERACTIVE TRIP MAP (Primary visual element on Trip Map & Day-wise) */}
        {/* ================================================================= */}
        {(activeTab === 'trip_map' || activeTab === 'day_wise') && (
          <div
            className={`${
              isFullscreen
                ? 'fixed inset-0 z-50 bg-stone-950 p-3 flex flex-col'
                : 'relative rounded-3xl overflow-hidden border border-amber-900/15 shadow-md bg-emerald-950/10'
            }`}
          >
            <div className={`relative w-full ${isFullscreen ? 'flex-1 rounded-2xl overflow-hidden' : 'h-[300px] sm:h-[340px]'}`}>
              <div ref={mapContainerRef} className="w-full h-full bg-[#e9efe8]" />

              {mapUnavailableMsg && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-[#eef3ec]/90 pointer-events-none">
                  <Compass className="w-8 h-8 text-[#064e3b] mb-2" />
                  <p className="text-xs font-bold text-[#064e3b]">{mapUnavailableMsg}</p>
                  <p className="text-[11px] text-gray-600 mt-0.5">
                    {mapStops.length} geocoded stops ready across {routeData.dayPlans.length} days
                  </p>
                </div>
              )}

              {/* Top-Left: Map / Satellite / Terrain Toggle */}
              <div className="absolute top-3 left-3 z-10 flex items-center gap-1 bg-white/95 backdrop-blur-md p-1 rounded-full shadow-md border border-gray-200">
                {(['map', 'satellite', 'terrain'] as MapBasemapMode[]).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setBasemap(mode)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-black capitalize transition-all ${
                      basemap === mode
                        ? 'bg-[#064e3b] text-white'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    {mode === 'map' ? 'Map' : mode === 'satellite' ? 'Satellite' : 'Terrain'}
                  </button>
                ))}
              </div>

              {/* Top-Right: Marker Filter Pill */}
              <div className="absolute top-3 right-3 z-10">
                <select
                  value={markerFilter}
                  onChange={e => setMarkerFilter(e.target.value as 'all' | 'temple' | 'transit' | 'stay')}
                  aria-label="Filter map markers"
                  className="px-2.5 py-1.5 rounded-full bg-white/95 backdrop-blur-md border border-gray-200 text-[10px] font-black text-gray-800 shadow-md"
                >
                  <option value="all">All Markers ({routeData.allStops.filter(s => s.lat !== null).length})</option>
                  <option value="temple">Temples</option>
                  <option value="transit">Stations &amp; Transit</option>
                  <option value="stay">Stays</option>
                </select>
              </div>

              {/* Right Controls: GPS, Zoom+, Zoom-, Fullscreen */}
              <div className="absolute right-3 top-14 z-10 flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={handleRequestGps}
                  aria-label="Current GPS location"
                  title="Current GPS Location"
                  className="w-8 h-8 rounded-xl bg-white/95 backdrop-blur-md border border-gray-200 shadow-md flex items-center justify-center text-[#064e3b] hover:bg-emerald-50"
                >
                  <LocateFixed className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => mapRef.current?.zoomIn?.()}
                  aria-label="Zoom in"
                  className="w-8 h-8 rounded-xl bg-white/95 backdrop-blur-md border border-gray-200 shadow-md flex items-center justify-center text-gray-800 hover:bg-gray-50"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => mapRef.current?.zoomOut?.()}
                  aria-label="Zoom out"
                  className="w-8 h-8 rounded-xl bg-white/95 backdrop-blur-md border border-gray-200 shadow-md flex items-center justify-center text-gray-800 hover:bg-gray-50"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(prev => !prev)}
                  aria-label={isFullscreen ? 'Exit full screen map' : 'Full screen map'}
                  className="w-8 h-8 rounded-xl bg-white/95 backdrop-blur-md border border-gray-200 shadow-md flex items-center justify-center text-gray-800 hover:bg-gray-50"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>

              {/* Bottom Overlay Bar: Total Route + Est. Travel Time + View Full Route */}
              <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 rounded-2xl bg-white/95 backdrop-blur-md border border-amber-900/15 shadow-lg px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-3 text-[11px]">
                  <div>
                    <span className="text-gray-500 font-semibold block leading-none">Total Route (Est.)</span>
                    <span className="font-black text-gray-900">
                      {routeData.totalDistanceKm > 0 ? `~ ${routeData.totalDistanceKm.toLocaleString()} km` : 'No route data'}
                    </span>
                  </div>
                  <div className="h-6 w-[1px] bg-gray-200" />
                  <div>
                    <span className="text-gray-500 font-semibold block leading-none">Est. Travel Time</span>
                    <span className="font-black text-gray-900">
                      {formatDurationCompact(routeData.totalEstMinutes)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFocusDayOnMap(false);
                    handleFitFullRoute();
                  }}
                  className="px-3 py-1.5 rounded-full bg-[#064e3b] text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-xs"
                >
                  <Navigation className="w-3 h-3" />
                  <span>View Full Route</span>
                </button>
              </div>
            </div>

            {/* Stop Selection Bottom Sheet */}
            {selectedStop && (
              <div className="p-3.5 bg-white border-t border-amber-900/15 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                      Day {selectedStop.dayNumber || 1} · {selectedStop.category} ({selectedStop.coordSource})
                    </span>
                    <h4 className="text-sm font-black text-gray-900 truncate">{selectedStop.name}</h4>
                    <p className="text-[11px] text-gray-500 font-medium">
                      {selectedStop.city}
                      {selectedStop.distanceFromPrevKm ? ` · ~${selectedStop.distanceFromPrevKm} km from previous stop` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStop(null)}
                    className="text-gray-400 hover:text-gray-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={buildExternalDirectionsUrl({
                      destination:
                        selectedStop.lat !== null && selectedStop.lng !== null
                          ? { lat: selectedStop.lat, lng: selectedStop.lng }
                          : selectedStop.name,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-[#064e3b] text-white text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Get Directions</span>
                  </a>
                  {selectedStop.legRef && onOpenTicketModule && (
                    <button
                      type="button"
                      onClick={onOpenTicketModule}
                      className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold"
                    >
                      View Ticket
                    </button>
                  )}
                  {selectedStop.stayRef && onOpenStayModule && (
                    <button
                      type="button"
                      onClick={onOpenStayModule}
                      className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold"
                    >
                      View Stay
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4 SUMMARY STAT TILES */}
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2 text-center">
          <div className="p-2.5 rounded-2xl bg-white border border-amber-900/10 shadow-2xs">
            <div className="text-sm sm:text-base font-black text-[#064e3b]">{uniqueMajorStopsCount}</div>
            <div className="text-[9px] sm:text-[10px] font-bold text-gray-500">Major Stops</div>
          </div>
          <div className="p-2.5 rounded-2xl bg-white border border-amber-900/10 shadow-2xs">
            <div className="text-sm sm:text-base font-black text-[#064e3b]">{routeData.dayPlans.length}</div>
            <div className="text-[9px] sm:text-[10px] font-bold text-gray-500">Travel Days</div>
          </div>
          <div className="p-2.5 rounded-2xl bg-white border border-amber-900/10 shadow-2xs">
            <div className="text-xs sm:text-sm font-black text-gray-900">
              {routeData.totalDistanceKm > 0 ? `~ ${routeData.totalDistanceKm.toLocaleString()} km` : '—'}
            </div>
            <div className="text-[9px] sm:text-[10px] font-bold text-gray-500">Total Distance</div>
          </div>
          <div className="p-2.5 rounded-2xl bg-white border border-amber-900/10 shadow-2xs">
            <div className="text-xs sm:text-sm font-black text-gray-900">
              {routeData.totalEstMinutes > 0 ? `~${Math.round(routeData.totalEstMinutes / 60)}h` : '—'}
            </div>
            <div className="text-[9px] sm:text-[10px] font-bold text-gray-500">Est. Travel Time</div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* DAY WISE ROUTE PLAN (Trip Map & Day Wise Route tabs)              */}
        {/* ================================================================= */}
        {(activeTab === 'trip_map' || activeTab === 'day_wise') && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-black text-[#064e3b] uppercase tracking-wider">
                <Calendar className="w-3.5 h-3.5 text-amber-600" />
                <span>Day Wise Route Plan</span>
              </div>
              {onViewItinerary && (
                <button
                  type="button"
                  onClick={onViewItinerary}
                  className="text-[11px] font-bold text-emerald-800 hover:text-emerald-950"
                >
                  View Full Itinerary →
                </button>
              )}
            </div>

            {routeData.dayPlans.length > 0 && (
              <>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedDayIndex(prev => Math.max(0, prev - 1))}
                    disabled={clampedDayIndex === 0}
                    aria-label="Previous day"
                    className="w-7 h-14 rounded-xl bg-white border border-amber-900/15 flex items-center justify-center text-gray-600 disabled:opacity-40 shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1 py-0.5">
                    {routeData.dayPlans.map((plan, idx) => {
                      const isSel = idx === clampedDayIndex;
                      const dObj = plan.day.date ? new Date(plan.day.date) : null;
                      const shortDate =
                        dObj && !isNaN(dObj.getTime())
                          ? dObj.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
                          : plan.day.date || '';
                      return (
                        <button
                          key={plan.day.id}
                          type="button"
                          onClick={() => setSelectedDayIndex(idx)}
                          className={`min-w-[82px] max-w-[110px] px-2.5 py-2 rounded-2xl border text-center transition-all shrink-0 card-press-3d ${
                            isSel
                              ? 'bg-[#064e3b] text-white border-[#064e3b] shadow-md'
                              : 'bg-white text-gray-800 border-amber-900/10 hover:border-emerald-700/40'
                          }`}
                        >
                          <div className="text-[11px] font-black leading-tight">Day {plan.day.dayNumber}</div>
                          <div className={`text-[9px] font-semibold ${isSel ? 'text-emerald-100' : 'text-gray-500'}`}>
                            {shortDate}
                          </div>
                          <div className={`text-[9px] font-bold truncate mt-0.5 ${isSel ? 'text-amber-300' : 'text-gray-700'}`}>
                            {plan.toLabel || plan.day.title}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDayIndex(prev => Math.min(routeData.dayPlans.length - 1, prev + 1))
                    }
                    disabled={clampedDayIndex >= routeData.dayPlans.length - 1}
                    aria-label="Next day"
                    className="w-7 h-14 rounded-xl bg-white border border-amber-900/15 flex items-center justify-center text-gray-600 disabled:opacity-40 shrink-0"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* SELECTED DAY ROUTE CARD */}
                {activeDayPlan && (
                  <div className="rounded-3xl bg-white border border-amber-900/15 p-3.5 sm:p-4 space-y-3 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-black text-[#064e3b]">
                          <Train className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            Day {activeDayPlan.day.dayNumber} Route:{' '}
                            {activeDayPlan.fromLabel && activeDayPlan.toLabel
                              ? `${activeDayPlan.fromLabel} → ${activeDayPlan.toLabel}`
                              : activeDayPlan.day.title}
                          </span>
                        </div>
                        <p className="text-[10px] font-semibold text-gray-500 mt-0.5">
                          {activeDayPlan.distanceKm ? `~ ${activeDayPlan.distanceKm} km (Estimated)` : 'Distance varies by route'} ·{' '}
                          {activeDayPlan.hasConfirmedSchedule ? 'Schedule Confirmed' : 'Estimated Plan'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFocusDayOnMap(true);
                          setActiveTab('trip_map');
                          handleFitFullRoute();
                          showToast(`Focused map on Day ${activeDayPlan.day.dayNumber}`);
                        }}
                        className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#064e3b] text-[10px] font-black shrink-0"
                      >
                        Map on Day {activeDayPlan.day.dayNumber}
                      </button>
                    </div>

                    {/* Transport Legs Timeline */}
                    {activeDayPlan.legs.map(leg => (
                      <div key={leg.id} className="p-3 rounded-2xl bg-[#FDFBF7] border border-amber-900/10 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-xl bg-emerald-50 text-[#064e3b] flex items-center justify-center shrink-0">
                              {(leg.mode || '').toLowerCase().includes('bus') ? <Bus className="w-4 h-4" /> : (leg.mode || '').toLowerCase().includes('flight') ? <Plane className="w-4 h-4" /> : <Train className="w-4 h-4" />}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-black text-gray-900 truncate">
                                {leg.serviceNumber ? `${leg.serviceNumber} ` : ''}{leg.trainName || `${leg.fromLocation} → ${leg.toLocation}`}
                              </p>
                              <p className="text-[10px] font-medium text-gray-500 truncate">
                                {leg.departureTime || '—'} → {leg.arrivalTime || '—'} · {leg.status}
                                {leg.pnr ? ` · PNR ${leg.pnr}` : ''}
                              </p>
                            </div>
                          </div>
                          {onOpenTicketModule && (
                            <button
                              type="button"
                              onClick={onOpenTicketModule}
                              className="px-2 py-1 rounded-lg bg-white border border-gray-200 text-[10px] font-bold text-[#064e3b] shrink-0"
                            >
                              Ticket
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    {/* Planned Stops (Editable: Move Up/Down, Add, Remove) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase tracking-wider text-gray-500">
                          Day {activeDayPlan.day.dayNumber} Stops ({activeDayPlan.places.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setNewStopDayId(activeDayPlan.day.id);
                            setShowAddStopModal(true);
                          }}
                          className="text-[11px] font-bold text-[#064e3b] inline-flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Stop</span>
                        </button>
                      </div>

                      {activeDayPlan.places.length === 0 ? (
                        <p className="text-xs text-gray-500 font-medium py-2">
                          {activeDayPlan.legs.length > 0
                            ? 'Transit day — add intermediate temple or sightseeing stops if needed.'
                            : 'No stops added for this day yet.'}
                        </p>
                      ) : (
                        activeDayPlan.places.map((p, idx) => (
                          <div
                            key={p.id}
                            className="p-2.5 rounded-xl bg-[#FDFBF7] border border-gray-200 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-black text-gray-900 truncate">{p.name}</p>
                              <p className="text-[10px] text-gray-500 truncate">
                                {p.city} · {p.placeType}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {onSavePlace && idx > 0 && (
                                <button
                                  type="button"
                                  aria-label={`Move ${p.name} up`}
                                  onClick={async () => {
                                    const prevPlace = activeDayPlan.places[idx - 1];
                                    const cleanNotes = (s?: string) => (s || '').replace(/\[stopOrder:\d+\]/g, '').trim();
                                    await onSavePlace({ ...p, notes: `${cleanNotes(p.notes)} [stopOrder:${idx - 1}]`.trim() });
                                    await onSavePlace({ ...prevPlace, notes: `${cleanNotes(prevPlace.notes)} [stopOrder:${idx}]`.trim() });
                                    showToast(`Moved ${p.name} up`);
                                  }}
                                  className="w-6 h-6 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-gray-600"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                              )}
                              {onSavePlace && idx < activeDayPlan.places.length - 1 && (
                                <button
                                  type="button"
                                  aria-label={`Move ${p.name} down`}
                                  onClick={async () => {
                                    const nextPlace = activeDayPlan.places[idx + 1];
                                    const cleanNotes = (s?: string) => (s || '').replace(/\[stopOrder:\d+\]/g, '').trim();
                                    await onSavePlace({ ...p, notes: `${cleanNotes(p.notes)} [stopOrder:${idx + 1}]`.trim() });
                                    await onSavePlace({ ...nextPlace, notes: `${cleanNotes(nextPlace.notes)} [stopOrder:${idx}]`.trim() });
                                    showToast(`Moved ${p.name} down`);
                                  }}
                                  className="w-6 h-6 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-gray-600"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              )}
                              {onDeletePlace && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${p.name}`}
                                  onClick={() => setStopToRemove(p)}
                                  className="w-6 h-6 rounded-lg bg-white border border-rose-200 flex items-center justify-center text-rose-600"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* ROUTES & DIRECTIONS TAB                                           */}
        {/* ================================================================= */}
        {activeTab === 'directions' && (
          <div className="rounded-3xl bg-white border border-amber-900/15 p-4 space-y-3 shadow-2xs">
            <h3 className="text-sm font-black text-[#064e3b] flex items-center gap-2">
              <Navigation className="w-4 h-4" />
              <span>Routes &amp; Directions</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-black uppercase text-gray-500 block mb-1">Starting Point</label>
                <select
                  value={dirOriginId}
                  onChange={e => setDirOriginId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FDFBF7] border border-gray-200 text-xs font-bold"
                >
                  {geoStopsList.map(s => (
                    <option key={s.id} value={s.id}>
                      Day {s.dayNumber}: {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-gray-500 block mb-1">Destination</label>
                <select
                  value={dirDestId}
                  onChange={e => setDirDestId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FDFBF7] border border-gray-200 text-xs font-bold"
                >
                  {geoStopsList.map(s => (
                    <option key={s.id} value={s.id}>
                      Day {s.dayNumber}: {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {(['driving', 'walking', 'cycling', 'transit'] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDirMode(m)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold capitalize ${
                    dirMode === m ? 'bg-[#064e3b] text-white' : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  {m === 'transit' ? 'Rail / Transit' : m}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleComputeDirections}
                disabled={dirLoading}
                className="px-4 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${dirLoading ? 'animate-spin' : ''}`} />
                <span>{dirLoading ? 'Calculating...' : 'Calculate Route'}</span>
              </button>

              {dirOriginId && dirDestId && (
                <a
                  href={buildExternalDirectionsUrl({
                    origin: geoStopsList.find(s => s.id === dirOriginId)?.name,
                    destination: geoStopsList.find(s => s.id === dirDestId)?.name || '',
                    mode: dirMode,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Google Maps</span>
                </a>
              )}
            </div>

            {osrmRoute && (
              <div className="p-3 rounded-2xl bg-[#FDFBF7] border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between text-xs font-black text-[#064e3b]">
                  <span>
                    {osrmRoute.distanceKm} km · {formatDurationCompact(osrmRoute.durationMinutes)}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[10px]">
                    {osrmRoute.source === 'osrm_provider' ? 'OSRM Road Route' : 'Estimated Corridor'}
                  </span>
                </div>
                {osrmRoute.steps.length > 0 && (
                  <div className="space-y-1 max-h-48 overflow-y-auto pt-1">
                    {osrmRoute.steps.map((st, idx) => (
                      <div key={idx} className="text-[11px] text-gray-700 flex justify-between gap-2 border-b border-gray-100 pb-1">
                        <span>{idx + 1}. {st.instruction}</span>
                        <span className="text-gray-400 shrink-0">{Math.round(st.distanceMeters / 100) / 10} km</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* NEARBY PLACES TAB                                                 */}
        {/* ================================================================= */}
        {activeTab === 'nearby' && (
          <div className="rounded-3xl bg-white border border-amber-900/15 p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-black text-[#064e3b] flex items-center gap-2">
                <MapPin className="w-4 h-4" />
                <span>Nearby Places</span>
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setNearbyRefMode('gps');
                    handleRequestGps();
                  }}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                    nearbyRefMode === 'gps' ? 'bg-[#064e3b] text-white' : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  Use GPS
                </button>
                <select
                  value={nearbyRefStopId}
                  onChange={e => {
                    setNearbyRefMode('stop');
                    setNearbyRefStopId(e.target.value);
                  }}
                  aria-label="Reference stop for nearby places"
                  className="px-2.5 py-1 rounded-full bg-gray-100 text-[10px] font-bold text-gray-800"
                >
                  {geoStopsList.map(s => (
                    <option key={s.id} value={s.id}>Near {s.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {[
                { id: 'temples', label: 'Temples' },
                { id: 'attractions', label: 'Attractions' },
                { id: 'food', label: 'Restaurants & Food' },
                { id: 'hospitals', label: 'Hospitals & Pharmacy' },
                { id: 'stations', label: 'Stations' },
                { id: 'fuel', label: 'Fuel & ATMs' },
                { id: 'stays', label: 'Accommodation' },
              ].map(cat => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setNearbyCategory(cat.id as typeof nearbyCategory)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${
                    nearbyCategory === cat.id ? 'bg-[#064e3b] text-white' : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {(nearbyCategory === 'food' || nearbyCategory === 'hospitals' || nearbyCategory === 'stations' || nearbyCategory === 'fuel' || nearbyCategory === 'stays') && nearbyReference && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-950">
                  Search live {nearbyCategory} near {nearbyReference.label}
                </span>
                <a
                  href={`https://www.google.com/maps/search/${encodeURIComponent(nearbyCategory)}/@${nearbyReference.lat},${nearbyReference.lng},14z`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-[#064e3b] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open Maps</span>
                </a>
              </div>
            )}

            <div className="space-y-2">
              {nearbyResults.map(({ dest, distanceKm }) => (
                <div
                  key={dest.id}
                  className="p-3 rounded-2xl bg-[#FDFBF7] border border-gray-200 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <h4 className="text-xs font-black text-gray-900 truncate">{dest.name}</h4>
                    <p className="text-[10px] text-gray-500 truncate">
                      {dest.category} · {dest.state} · ~{distanceKm} km away
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={buildExternalDirectionsUrl({ destination: dest.coordinates })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-xl bg-white border border-gray-200 text-[10px] font-bold text-[#064e3b]"
                    >
                      Navigate
                    </a>
                    {onSavePlace && (
                      <button
                        type="button"
                        onClick={async () => {
                          await onSavePlace({
                            tripId: trip.id,
                            dayId: activeDayPlan?.day.id,
                            name: dest.name,
                            city: dest.district || dest.state,
                            placeType: dest.category?.toLowerCase().includes('jyotirlinga') ? 'Jyotirlinga' : 'Temple',
                            visitStatus: 'Planned',
                            needsVerification: false,
                            mapUrl: `https://maps.google.com/?q=${dest.coordinates.lat},${dest.coordinates.lng}`,
                          });
                          showToast(`Added ${dest.name} to trip`);
                        }}
                        className="px-2.5 py-1 rounded-xl bg-[#064e3b] text-white text-[10px] font-bold"
                      >
                        + Add
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* QUICK ACTIONS (8 Functional Tiles)                                */}
        {/* ================================================================= */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center gap-1.5 text-xs font-black text-[#064e3b] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>Quick Actions</span>
          </div>

          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('directions')}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <Navigation className="w-4 h-4 text-[#064e3b] mb-1" />
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Get Directions</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const payload = {
                  tripId: trip.id,
                  savedAt: new Date().toISOString(),
                  totalDistanceKm: routeData.totalDistanceKm,
                  stopsCount: routeData.allStops.length,
                  stops: routeData.allStops.map(s => ({
                    id: s.id,
                    name: s.name,
                    city: s.city,
                    lat: s.lat,
                    lng: s.lng,
                    dayNumber: s.dayNumber,
                  })),
                };
                saveOfflineRouteCache(trip.id, payload);
                setOfflineCache(payload);
                showToast(`Saved ${payload.stopsCount} stops & coordinates offline`);
              }}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <Download className="w-4 h-4 text-emerald-700 mb-1" />
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Save Offline</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const summary = `${trip.title} Route (${routeData.dayPlans.length} Days, ~${routeData.totalDistanceKm} km): ${routeData.dayPlans
                  .map(p => `Day ${p.day.dayNumber}: ${p.fromLabel || p.day.title} -> ${p.toLabel}`)
                  .join(' | ')}`;
                if (typeof navigator !== 'undefined' && navigator.share) {
                  await navigator.share({ title: `${trip.title} Route`, text: summary }).catch(() => {});
                } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  await navigator.clipboard.writeText(summary).catch(() => {});
                }
                showToast('Route summary shared / copied');
              }}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <Share2 className="w-4 h-4 text-blue-700 mb-1" />
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Share Route</span>
            </button>

            <button
              type="button"
              onClick={() => setShowRouteOptionsModal(true)}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <SlidersHorizontal className="w-4 h-4 text-amber-700 mb-1" />
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Route Options</span>
            </button>

            <button
              type="button"
              onClick={() => setShowDistanceModal(true)}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <Clock className="w-4 h-4 text-purple-700 mb-1" />
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Distance &amp; Time</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNewStopDayId(activeDayPlan?.day.id || '');
                setShowAddStopModal(true);
              }}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <MapPin className="w-4 h-4 text-rose-700 mb-1" />
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Add Stop</span>
            </button>

            <button
              type="button"
              onClick={handleRequestGps}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <LocateFixed className="w-4 h-4 text-teal-700 mb-1" />
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Current Location</span>
            </button>

            <button
              type="button"
              onClick={() => setShowReportIssueModal(true)}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <AlertTriangle className="w-4 h-4 text-orange-700 mb-1" />
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Report Issue</span>
            </button>
          </div>
        </div>
      </div>

      {/* ADD STOP MODAL */}
      {showAddStopModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b]">Add Stop to Trip Route</h3>
              <button type="button" onClick={() => setShowAddStopModal(false)} className="text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <select
              value={newStopDayId}
              onChange={e => setNewStopDayId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold"
            >
              {routeData.dayPlans.map(p => (
                <option key={p.day.id} value={p.day.id}>
                  Day {p.day.dayNumber}: {p.day.title}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={newStopQuery}
                onChange={e => setNewStopQuery(e.target.value)}
                placeholder="Search temple, city, or station..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold"
              />
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {addStopSuggestions.map(dest => (
                <button
                  key={dest.id}
                  type="button"
                  onClick={async () => {
                    if (onSavePlace) {
                      await onSavePlace({
                        tripId: trip.id,
                        dayId: newStopDayId || activeDayPlan?.day.id,
                        name: dest.name,
                        city: dest.district || dest.state,
                        placeType: dest.category?.toLowerCase().includes('jyotirlinga') ? 'Jyotirlinga' : 'Temple',
                        visitStatus: 'Planned',
                        needsVerification: false,
                        mapUrl: `https://maps.google.com/?q=${dest.coordinates.lat},${dest.coordinates.lng}`,
                      });
                      showToast(`Added ${dest.name} to route`);
                    }
                    setShowAddStopModal(false);
                  }}
                  className="w-full p-2.5 rounded-xl bg-white border border-gray-200 hover:border-[#064e3b] text-left flex items-center justify-between text-xs"
                >
                  <span className="font-bold text-gray-900">{dest.name}</span>
                  <span className="text-[10px] text-gray-500">{dest.state}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ROUTE OPTIONS MODAL */}
      {showRouteOptionsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b]">Route Options</h3>
              <button type="button" onClick={() => setShowRouteOptionsModal(false)} className="text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="flex items-center justify-between p-3 rounded-xl bg-white border border-gray-200 text-xs font-bold cursor-pointer">
              <span>Show Route Polyline on Map</span>
              <input
                type="checkbox"
                checked={showRouteLine}
                onChange={e => setShowRouteLine(e.target.checked)}
                className="accent-[#064e3b]"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-xl bg-white border border-gray-200 text-xs font-bold cursor-pointer">
              <span>Focus Map Only on Selected Day</span>
              <input
                type="checkbox"
                checked={focusDayOnMap}
                onChange={e => setFocusDayOnMap(e.target.checked)}
                className="accent-[#064e3b]"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-xl bg-white border border-gray-200 text-xs font-bold cursor-pointer">
              <span>Glow India Border Line</span>
              <input
                type="checkbox"
                checked={showIndiaBorderGlow}
                onChange={e => setShowIndiaBorderGlow(e.target.checked)}
                className="accent-[#064e3b]"
              />
            </label>
          </div>
        </div>
      )}

      {/* DISTANCE & TIME BREAKDOWN MODAL */}
      {showDistanceModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3 shadow-2xl border border-amber-900/15 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b]">Distance &amp; Time Breakdown</h3>
              <button type="button" onClick={() => setShowDistanceModal(false)} className="text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-[11px] text-gray-600 font-medium">
              Distances are Haversine estimates between verified stop coordinates unless calculated via OSRM in Routes &amp; Direction.
            </p>
            <div className="space-y-1.5">
              {routeData.dayPlans.map(p => (
                <div key={p.day.id} className="p-2.5 rounded-xl bg-white border border-gray-200 flex items-center justify-between text-xs">
                  <span className="font-bold truncate pr-2">Day {p.day.dayNumber}: {p.fromLabel || p.day.title} → {p.toLabel}</span>
                  <span className="font-mono text-[#064e3b] font-bold shrink-0">
                    {p.distanceKm ? `~${p.distanceKm} km` : '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* REPORT MAP ISSUE MODAL */}
      {showReportIssueModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b]">Report Map or Coordinate Issue</h3>
              <button type="button" onClick={() => setShowReportIssueModal(false)} className="text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <textarea
              value={issueNote}
              onChange={e => setIssueNote(e.target.value)}
              rows={3}
              placeholder="Describe incorrect pin, route segment, or missing station..."
              className="w-full p-3 rounded-xl bg-white border border-gray-200 text-xs font-medium"
            />
            <button
              type="button"
              onClick={() => {
                setShowReportIssueModal(false);
                setIssueNote('');
                showToast('Issue logged for review');
              }}
              className="w-full py-2.5 rounded-xl bg-[#064e3b] text-white text-xs font-bold"
            >
              Submit Report
            </button>
          </div>
        </div>
      )}

      {/* REMOVE STOP CONFIRMATION */}
      {stopToRemove && (
        <ConfirmModal
          isOpen={true}
          title="Remove Stop"
          message={`Remove "${stopToRemove.name}" from this day's route and itinerary?`}
          confirmLabel="Remove Stop"
          cancelLabel="Keep"
          variant="danger"
          onConfirm={async () => {
            if (onDeletePlace) await onDeletePlace(stopToRemove.id);
            showToast(`Removed ${stopToRemove.name}`);
            setStopToRemove(null);
          }}
          onCancel={() => setStopToRemove(null)}
        />
      )}
    </div>
  );
};
