'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  ArrowRight,
  Bookmark,
  Camera,
  CheckCircle2,
  Compass,
  Image as ImageIcon,
  Layers,
  Minus,
  MoreVertical,
  Plus,
  RotateCcw,
  Route,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { AtlasDestination, INDIAN_STATES } from '@/lib/atlas-data';
import {
  getCanonicalDestinations,
  getCanonicalMeta,
  getCategoryFallbackImage,
  resolveCanonicalDestinationId,
} from '@/lib/destination-classification';
import {
  discoverDestinationImage,
  getEffectiveDestinationImageUrl,
  restoreAutomaticDestinationImage,
} from '@/lib/destination-image-engine';
import { CoverImagePickerModal } from '@/components/modals/CoverImagePickerModal';
import {
  computeMapVisibleDestinations,
  createInitialMapFilterState,
  getSearchSuggestions,
  hasActiveMapFilters,
  type MapFilterState,
  type MapStatusFilter,
} from '@/lib/map-filter';
import { VERIFIED_TEMPLE_DATABASE } from '@/lib/temple-knowledge';
import { CATEGORIES_REGISTRY } from '@/data/categories-registry';
import indiaStatesGeoJSON from '@/data/india-states.json';
import { configureMapLibreWorker } from '@/lib/maplibre-worker';
import { getActiveQuestionnaireSync } from '@/lib/auth';
import { loadUserDestinationMarks, saveUserDestinationMarks } from './ExploreIndiaView';
import { calculateHaversineKm } from './TravelResourcesAndTools';
import { Place, TripNote } from '@/types/trip';

interface India3DMapViewProps {
  places?: Place[];
  notes?: TripNote[];
  initialRegion?: string;
  initialSelectedDestId?: string;
}

type BasemapStyle = 'satellite' | 'topo' | 'dark';

const BASEMAPS: Record<BasemapStyle, { label: string; url: string }> = {
  satellite: {
    label: 'Satellite 3D',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  },
  topo: {
    label: 'Terrain',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
  },
  dark: {
    label: 'Dark Atlas',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  },
};

const INDIA_DEFAULT_CENTER: [number, number] = [78.9629, 22.5937];
const INDIA_DEFAULT_ZOOM = 4.05;

export const India3DMapView: React.FC<India3DMapViewProps> = ({
  notes = [],
  initialRegion,
  initialSelectedDestId,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const selectedCardRef = useRef<HTMLDivElement>(null);
  const questionnaire = getActiveQuestionnaireSync();

  const canonicalDestinations = useMemo(() => getCanonicalDestinations(), []);
  const [basemap, setBasemap] = useState<BasemapStyle>('satellite');
  const [is3D, setIs3D] = useState(true);
  const [filterState, setFilterState] = useState<MapFilterState>(() => {
    const resolvedId = initialSelectedDestId ? resolveCanonicalDestinationId(initialSelectedDestId) : '';
    const matched = resolvedId
      ? canonicalDestinations.find((d) => d.id === resolvedId)
      : undefined;
    const base = createInitialMapFilterState(initialRegion || matched?.state);
    return matched ? { ...base, mode: 'selected', selectedDestId: matched.id } : base;
  });
  const [marks, setMarks] = useState(() => loadUserDestinationMarks());
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [routeStops, setRouteStops] = useState<AtlasDestination[]>([]);
  const [mapReady, setMapReady] = useState(false);
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [imageVersion, setImageVersion] = useState(0);

  const visibleDestinations = useMemo(
    () => computeMapVisibleDestinations(canonicalDestinations, filterState, marks),
    [canonicalDestinations, filterState, marks]
  );

  const searchSuggestions = useMemo(
    () => getSearchSuggestions(canonicalDestinations, filterState.searchQuery, 8),
    [canonicalDestinations, filterState.searchQuery]
  );

  const selectedDest = useMemo(() => {
    if (!filterState.selectedDestId) return null;
    const resolvedId = resolveCanonicalDestinationId(filterState.selectedDestId);
    return canonicalDestinations.find((d) => d.id === resolvedId) || null;
  }, [canonicalDestinations, filterState.selectedDestId]);

  // Sync incoming initialSelectedDestId / initialRegion when switching places without page refresh
  useEffect(() => {
    if (!initialSelectedDestId && !initialRegion) return;
    const resolvedId = initialSelectedDestId ? resolveCanonicalDestinationId(initialSelectedDestId) : '';
    const matched = resolvedId
      ? canonicalDestinations.find((d) => d.id === resolvedId)
      : undefined;
    const base = createInitialMapFilterState(initialRegion || matched?.state);
    setFilterState(matched ? { ...base, mode: 'selected', selectedDestId: matched.id } : base);
  }, [initialSelectedDestId, initialRegion, canonicalDestinations]);

  useEffect(() => {
    if (!selectedDest) return;
    selectedCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    let cancelled = false;
    discoverDestinationImage(selectedDest).then((rec) => {
      if (!cancelled && rec) setImageVersion((v) => v + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedDest]);

  const toGeoJson = (list: AtlasDestination[], activeId?: string | null) => ({
    type: 'FeatureCollection' as const,
    features: list.map((d) => ({
      type: 'Feature' as const,
      properties: {
        id: d.id,
        name: d.shortName || d.name,
        category: d.category,
        isSelected: d.id === activeId ? 1 : 0,
      },
      geometry: {
        type: 'Point' as const,
        coordinates: [d.coordinates.lng, d.coordinates.lat],
      },
    })),
  });

  const latestGeoJsonRef = useRef(toGeoJson(visibleDestinations, filterState.selectedDestId));
  latestGeoJsonRef.current = toGeoJson(visibleDestinations, filterState.selectedDestId);
  const filterStateRef = useRef(filterState);
  filterStateRef.current = filterState;
  const visibleDestinationsRef = useRef(visibleDestinations);
  visibleDestinationsRef.current = visibleDestinations;

  const shouldCluster = visibleDestinations.length > 150;
  const shouldClusterRef = useRef(shouldCluster);
  shouldClusterRef.current = shouldCluster;

  // Focus exact destination when opened via "View on 3D India Map"
  useEffect(() => {
    if (!initialSelectedDestId) return;
    const matched = canonicalDestinations.find((d) => d.id === initialSelectedDestId);
    if (!matched) return;
    setFilterState((prev) => ({
      ...prev,
      ...createInitialMapFilterState(initialRegion || matched.state),
      selectedDestId: matched.id,
    }));
    if (mapReady && mapRef.current?.flyTo) {
      mapRef.current.flyTo({
        center: [matched.coordinates.lng, matched.coordinates.lat],
        zoom: 9.2,
        pitch: is3D ? 52 : 0,
        duration: 850,
      });
    }
  }, [initialSelectedDestId, initialRegion, canonicalDestinations, mapReady, is3D]);

  // Auto-select first matching destination when filtered & none selected so bottom box is always visible
  useEffect(() => {
    if (filterState.mode !== 'idle' && visibleDestinations.length > 0 && !filterState.selectedDestId) {
      setFilterState((prev) => ({ ...prev, selectedDestId: visibleDestinations[0].id }));
    }
  }, [filterState.mode, filterState.selectedDestId, visibleDestinations]);

  // Initialize MapLibre GL JS 3D Map on client (re-runs only when basemap changes)
  useEffect(() => {
    if (typeof window === 'undefined' || !mapContainerRef.current) return;
    let cancelled = false;
    setMapReady(false);

    const initMap = async () => {
      try {
        const maplibreglModule = await import('maplibre-gl');
        if (cancelled || !mapContainerRef.current) return;
        const maplibregl = (maplibreglModule as any).default || maplibreglModule;
        configureMapLibreWorker(maplibreglModule);

        const initialMatch = initialSelectedDestId
          ? canonicalDestinations.find((d) => d.id === resolveCanonicalDestinationId(initialSelectedDestId))
          : null;

        const map = new maplibregl.Map({
          container: mapContainerRef.current,
          center: initialMatch
            ? [initialMatch.coordinates.lng, initialMatch.coordinates.lat]
            : INDIA_DEFAULT_CENTER,
          zoom: initialMatch ? 10.5 : INDIA_DEFAULT_ZOOM,
          pitch: is3D ? 45 : 0,
          bearing: 0,
          attributionControl: false,
          style: {
            version: 8,
            sources: {
              basemap: {
                type: 'raster',
                tiles: [BASEMAPS[basemap].url],
                tileSize: 256,
              },
              'india-states': {
                type: 'geojson',
                data: indiaStatesGeoJSON as any,
              },
            },
            layers: [
              { id: 'basemap-layer', type: 'raster', source: 'basemap' },
              {
                id: 'states-fill',
                type: 'fill',
                source: 'india-states',
                paint: { 'fill-color': '#0F5B44', 'fill-opacity': 0.08 },
              },
              {
                id: 'states-line',
                type: 'line',
                source: 'india-states',
                paint: { 'line-color': '#D4AF37', 'line-width': 1.4 },
              },
            ],
          },
        });

        map.on('load', () => {
          if (cancelled) return;
          map.resize();
          setMapReady(true);

          map.addSource('destinations-clustered', {
            type: 'geojson',
            data: shouldClusterRef.current
              ? latestGeoJsonRef.current
              : { type: 'FeatureCollection', features: [] },
            cluster: true,
            clusterMaxZoom: 9,
            clusterRadius: 45,
          });

          map.addSource('destinations-raw', {
            type: 'geojson',
            data: !shouldClusterRef.current
              ? latestGeoJsonRef.current
              : { type: 'FeatureCollection', features: [] },
            cluster: false,
          });

          // Cluster circles (only used when >150 destinations)
          map.addLayer({
            id: 'clusters',
            type: 'circle',
            source: 'destinations-clustered',
            filter: ['has', 'point_count'],
            paint: {
              'circle-color': '#0F5B44',
              'circle-radius': ['step', ['get', 'point_count'], 16, 25, 20, 100, 25],
              'circle-stroke-width': 2.5,
              'circle-stroke-color': '#D4AF37',
            },
          });

          map.addLayer({
            id: 'cluster-count',
            type: 'symbol',
            source: 'destinations-clustered',
            filter: ['has', 'point_count'],
            layout: {
              'text-field': '{point_count_abbreviated}',
              'text-size': 12,
            },
            paint: {
              'text-color': '#FAF6ED',
            },
          });

          // Unclustered pins from clustered source (when zoomed in on All-India)
          map.addLayer({
            id: 'destinations-clustered-unclustered',
            type: 'circle',
            source: 'destinations-clustered',
            filter: ['!', ['has', 'point_count']],
            paint: {
              'circle-radius': ['case', ['==', ['get', 'isSelected'], 1], 11, 7],
              'circle-color': ['case', ['==', ['get', 'isSelected'], 1], '#10B981', '#D4AF37'],
              'circle-stroke-width': ['case', ['==', ['get', 'isSelected'], 1], 3, 2],
              'circle-stroke-color': '#0B3528',
            },
          });

          // Generous transparent hit-target layer for direct state/filter pins (no clustering)
          map.addLayer({
            id: 'destinations-hit',
            type: 'circle',
            source: 'destinations-raw',
            paint: {
              'circle-radius': 15,
              'circle-color': '#000000',
              'circle-opacity': 0,
            },
          });

          // Visible destination pins (all places in selected state/filter shown individually)
          map.addLayer({
            id: 'destinations-circle',
            type: 'circle',
            source: 'destinations-raw',
            paint: {
              'circle-radius': ['case', ['==', ['get', 'isSelected'], 1], 11, 7],
              'circle-color': ['case', ['==', ['get', 'isSelected'], 1], '#10B981', '#D4AF37'],
              'circle-stroke-width': ['case', ['==', ['get', 'isSelected'], 1], 3, 2],
              'circle-stroke-color': '#0B3528',
            },
          });

          // Place labels on zoomed-in individual pins
          map.addLayer({
            id: 'destinations-label',
            type: 'symbol',
            source: 'destinations-raw',
            minzoom: 5.8,
            layout: {
              'text-field': ['get', 'name'],
              'text-size': 11,
              'text-offset': [0, 1.3],
              'text-anchor': 'top',
              'text-max-width': 12,
            },
            paint: {
              'text-color': '#FAF6ED',
              'text-halo-color': '#0B3528',
              'text-halo-width': 1.5,
            },
          });

          // Dedicated highlighted pin for the currently selected destination
          map.addSource('selected-destination', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
          map.addLayer({
            id: 'selected-pin-halo',
            type: 'circle',
            source: 'selected-destination',
            paint: {
              'circle-radius': 20,
              'circle-color': '#D4AF37',
              'circle-opacity': 0.28,
              'circle-stroke-width': 2,
              'circle-stroke-color': '#D4AF37',
            },
          });
          map.addLayer({
            id: 'selected-pin-core',
            type: 'circle',
            source: 'selected-destination',
            paint: {
              'circle-radius': 10,
              'circle-color': '#10B981',
              'circle-stroke-width': 3,
              'circle-stroke-color': '#FFFFFF',
            },
          });
          map.addLayer({
            id: 'selected-pin-label',
            type: 'symbol',
            source: 'selected-destination',
            layout: {
              'text-field': ['get', 'name'],
              'text-size': 12.5,
              'text-offset': [0, 1.5],
              'text-anchor': 'top',
              'text-max-width': 16,
            },
            paint: {
              'text-color': '#FFFFFF',
              'text-halo-color': '#0B3528',
              'text-halo-width': 2,
            },
          });

          // Single unified click handler in strict priority order: Pin -> Cluster -> New State
          map.on('click', (e: any) => {
            const bbox: [[number, number], [number, number]] = [
              [e.point.x - 14, e.point.y - 14],
              [e.point.x + 14, e.point.y + 14],
            ];

            const pinFeatures = map.queryRenderedFeatures(bbox, {
              layers: ['destinations-circle', 'destinations-hit', 'destinations-clustered-unclustered'],
            });
            const clickedId = resolveCanonicalDestinationId(pinFeatures?.[0]?.properties?.id || '');
            if (clickedId) {
              const found = canonicalDestinations.find((x) => x.id === clickedId);
              if (found) {
                setFilterState((prev) => ({
                  ...prev,
                  mode: prev.mode === 'idle' ? 'selected' : prev.mode,
                  selectedDestId: found.id,
                }));
                setMoreMenuOpen(false);
                map.easeTo({
                  center: [found.coordinates.lng, found.coordinates.lat],
                  duration: 450,
                });
              }
              return;
            }

            const clusterHit = map.queryRenderedFeatures(bbox, { layers: ['clusters'] });
            if (clusterHit.length > 0) {
              const clusterId = clusterHit[0]?.properties?.cluster_id;
              const src = map.getSource('destinations-clustered');
              if (clusterId && src?.getClusterExpansionZoom) {
                src.getClusterExpansionZoom(clusterId, (err: any, zoom: number) => {
                  if (err) return;
                  const coords = clusterHit[0]?.geometry?.coordinates;
                  if (coords) map.easeTo({ center: coords, zoom });
                });
              }
              return;
            }

            // Only switch state if user clicked a DIFFERENT state (prevents jumping when already inside a state!)
            const stateFeatures = map.queryRenderedFeatures(e.point, { layers: ['states-fill'] });
            const stProps = stateFeatures?.[0]?.properties;
            if (stProps) {
              const matchedState =
                INDIAN_STATES.find(
                  (s) =>
                    s.id === stProps.id ||
                    s.name.toLowerCase() === String(stProps.name || '').toLowerCase()
                )?.name || stProps.name;
              if (matchedState && matchedState !== filterStateRef.current.stateFilter) {
                handleStateChange(matchedState);
              }
            }
          });

          map.on('mousemove', (e: any) => {
            const bbox: [[number, number], [number, number]] = [
              [e.point.x - 12, e.point.y - 12],
              [e.point.x + 12, e.point.y + 12],
            ];
            const pinHit = map.queryRenderedFeatures(bbox, {
              layers: ['destinations-circle', 'destinations-hit', 'destinations-clustered-unclustered'],
            });
            if (pinHit.length > 0) {
              map.getCanvas().style.cursor = 'pointer';
              setHoverLabel(`${pinHit[0].properties?.name || 'Destination'} • Click for details`);
              return;
            }
            const clusterHit = map.queryRenderedFeatures(bbox, { layers: ['clusters'] });
            if (clusterHit.length > 0) {
              map.getCanvas().style.cursor = 'pointer';
              setHoverLabel(`${clusterHit[0].properties?.point_count || ''} places • Click to zoom`);
              return;
            }
            const stateHit = map.queryRenderedFeatures(e.point, { layers: ['states-fill'] });
            const hoverStateName = stateHit?.[0]?.properties?.name;
            if (hoverStateName && hoverStateName !== filterStateRef.current.stateFilter) {
              map.getCanvas().style.cursor = 'pointer';
              setHoverLabel(`${hoverStateName} • Click to explore places`);
              return;
            }
            map.getCanvas().style.cursor = '';
            setHoverLabel(null);
          });

          map.on('mouseleave', 'states-fill', () => {
            map.getCanvas().style.cursor = '';
            setHoverLabel(null);
          });
        });

        mapRef.current = map;
      } catch {
        // Headless/non-WebGL fallback handled gracefully
      }
    };

    initMap();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [basemap]);

  // Update GeoJSON sources whenever visibleDestinations or selectedDestId changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const clusteredSrc = map.getSource('destinations-clustered');
    const rawSrc = map.getSource('destinations-raw');
    const empty = { type: 'FeatureCollection' as const, features: [] };
    const data = toGeoJson(visibleDestinations, filterState.selectedDestId);
    if (shouldCluster) {
      clusteredSrc?.setData?.(data);
      rawSrc?.setData?.(empty);
    } else {
      clusteredSrc?.setData?.(empty);
      rawSrc?.setData?.(data);
    }

    const selectedSrc = map.getSource('selected-destination');
    if (selectedSrc?.setData) {
      selectedSrc.setData(
        selectedDest
          ? {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: {
                    id: selectedDest.id,
                    name: selectedDest.shortName || selectedDest.name,
                  },
                  geometry: {
                    type: 'Point',
                    coordinates: [selectedDest.coordinates.lng, selectedDest.coordinates.lat],
                  },
                },
              ],
            }
          : empty
      );
    }
  }, [visibleDestinations, filterState.selectedDestId, selectedDest, shouldCluster, mapReady]);

  // Fly to the selected destination whenever map becomes ready or selection changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !selectedDest) return;
    map.flyTo?.({
      center: [selectedDest.coordinates.lng, selectedDest.coordinates.lat],
      zoom: 10.5,
      pitch: is3D ? 45 : 0,
      duration: 650,
    });
  }, [selectedDest?.id, mapReady, is3D]);

  const toggleMark = (id: string, kind: 'visited' | 'wishlist') => {
    setMarks((prev) => {
      const list = kind === 'visited' ? prev.visitedIds : prev.wishlistIds;
      const nextList = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      const next =
        kind === 'visited' ? { ...prev, visitedIds: nextList } : { ...prev, wishlistIds: nextList };
      saveUserDestinationMarks(next);
      return next;
    });
  };

  const memoryCountForDest = (name: string) =>
    notes.filter((n) =>
      (n.location || n.title || '').toLowerCase().includes(name.split(' ')[0].toLowerCase())
    ).length;

  const handleStateChange = (nextState: string) => {
    setMoreMenuOpen(false);
    setFilterState((prev) => {
      const next: MapFilterState = {
        ...prev,
        stateFilter: nextState,
        selectedDestId: null,
        explicitAllRequested: false,
      };
      const active = hasActiveMapFilters(next);
      next.mode = active ? 'filtered' : 'idle';
      return next;
    });

    if (nextState !== 'All') {
      const stateDests = canonicalDestinations.filter((d) => d.state === nextState);
      if (stateDests.length > 0 && mapRef.current) {
        let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
        for (const d of stateDests) {
          if (d.coordinates.lng < minLng) minLng = d.coordinates.lng;
          if (d.coordinates.lat < minLat) minLat = d.coordinates.lat;
          if (d.coordinates.lng > maxLng) maxLng = d.coordinates.lng;
          if (d.coordinates.lat > maxLat) maxLat = d.coordinates.lat;
        }
        if (stateDests.length === 1 || (maxLng - minLng < 0.05 && maxLat - minLat < 0.05)) {
          mapRef.current.flyTo?.({
            center: [stateDests[0].coordinates.lng, stateDests[0].coordinates.lat],
            zoom: 7.2,
            duration: 700,
          });
        } else {
          mapRef.current.fitBounds?.(
            [
              [minLng, minLat],
              [maxLng, maxLat],
            ],
            { padding: 55, maxZoom: 8.5, duration: 750 }
          );
        }
      }
    }
  };

  const handleCategoryChange = (nextCat: string) => {
    setMoreMenuOpen(false);
    setFilterState((prev) => {
      const next: MapFilterState = {
        ...prev,
        categoryFilter: nextCat,
        selectedDestId: null,
        explicitAllRequested: false,
      };
      const active = hasActiveMapFilters(next);
      next.mode = active ? 'filtered' : 'idle';
      return next;
    });
  };

  const handleStatusButton = (st: MapStatusFilter) => {
    setMoreMenuOpen(false);
    setFilterState((prev) => {
      if (st === 'all') {
        // Explicit All tap: if state/category already selected, keep them; otherwise explicitly show clustered all
        return {
          ...prev,
          statusFilter: 'all',
          explicitAllRequested: true,
          mode: 'filtered',
          selectedDestId: null,
        };
      }
      return {
        ...prev,
        statusFilter: st,
        explicitAllRequested: false,
        mode: 'filtered',
        selectedDestId: null,
      };
    });
  };

  const handleSearchInput = (q: string) => {
    setFilterState((prev) => {
      if (!q.trim() && prev.mode === 'search') {
        const cleared: MapFilterState = {
          ...prev,
          searchQuery: '',
          selectedDestId: null,
        };
        cleared.mode = hasActiveMapFilters(cleared) ? 'filtered' : 'idle';
        return cleared;
      }
      return { ...prev, searchQuery: q };
    });
  };

  const handleSelectSearchResult = (dest: AtlasDestination) => {
    setMoreMenuOpen(false);
    setFilterState((prev) => ({
      ...prev,
      mode: 'search',
      searchQuery: dest.name,
      selectedDestId: dest.id,
      explicitAllRequested: false,
    }));
    mapRef.current?.flyTo?.({
      center: [dest.coordinates.lng, dest.coordinates.lat],
      zoom: 7.5,
      duration: 750,
    });
  };

  const handleResetMap = () => {
    setMoreMenuOpen(false);
    setDetailModalOpen(false);
    setFilterState(createInitialMapFilterState());
    mapRef.current?.flyTo?.({
      center: INDIA_DEFAULT_CENTER,
      zoom: INDIA_DEFAULT_ZOOM,
      pitch: is3D ? 40 : 0,
      bearing: 0,
      duration: 650,
    });
  };

  const focusDestination = (dest: AtlasDestination) => {
    setMoreMenuOpen(false);
    mapContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    mapRef.current?.flyTo?.({
      center: [dest.coordinates.lng, dest.coordinates.lat],
      zoom: 9.2,
      pitch: is3D ? 52 : 0,
      duration: 750,
    });
  };

  const handleShareSelected = async () => {
    if (!selectedDest) return;
    const text = `${selectedDest.name} (${selectedDest.state}) — ${selectedDest.coordinates.lat.toFixed(4)}°N, ${selectedDest.coordinates.lng.toFixed(4)}°E`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: selectedDest.name, text });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      }
      setShareToast('Destination coordinates copied!');
      setTimeout(() => setShareToast(null), 2200);
    } catch {
      setShareToast('Ready to share');
      setTimeout(() => setShareToast(null), 2000);
    }
  };

  const isFilteredActive = filterState.mode !== 'idle';

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-serif font-black text-[#0B3528] flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-[#0F5B44]" />
              <span>Bharat 3D Interactive Map</span>
            </h3>
            <p className="text-xs text-gray-500">
              {filterState.mode === 'idle'
                ? `${questionnaire ? `Ready for ${questionnaire.primaryRegion} • ` : ''}Clean India Satellite 3D view. Select a State, Category, Visited/Wishlist, or search to show markers.`
                : `Showing ${visibleDestinations.length} matching destination${visibleDestinations.length === 1 ? '' : 's'}${visibleDestinations.length > 100 ? ' (clustered — zoom in to expand)' : ''}.`}
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['satellite', 'topo', 'dark'] as BasemapStyle[]).map((bm) => (
              <button
                key={bm}
                type="button"
                onClick={() => setBasemap(bm)}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer ${
                  basemap === bm
                    ? 'bg-[#0B3528] text-white'
                    : 'bg-[#FAF6ED] text-[#0B3528] border border-[#E6D9C2]'
                }`}
              >
                {BASEMAPS[bm].label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                const next = !is3D;
                setIs3D(next);
                mapRef.current?.easeTo?.({ pitch: next ? 40 : 0 });
              }}
              className="px-2.5 py-1 rounded-xl bg-amber-100 text-amber-900 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Layers className="w-3 h-3" />
              <span>{is3D ? '3D On' : '2D'}</span>
            </button>
            {isFilteredActive && (
              <button
                type="button"
                onClick={handleResetMap}
                className="px-2.5 py-1 rounded-xl bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] text-[#0B3528] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Map</span>
              </button>
            )}
          </div>
        </div>

        {/* Controls: Search, State, Category, All / Visited / Wishlist */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterState.searchQuery}
              onChange={(e) => handleSearchInput(e.target.value)}
              placeholder="Search place on map..."
              className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-[#E6D9C2] text-xs bg-[#FAF6ED] text-[#0B3528]"
            />
            {filterState.searchQuery && (
              <button
                type="button"
                aria-label="Clear map search"
                onClick={() => handleSearchInput('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#0B3528] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <select
            value={filterState.stateFilter}
            onChange={(e) => handleStateChange(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528] bg-[#FAF6ED]"
          >
            <option value="All">All States &amp; UTs ({INDIAN_STATES.length})</option>
            {INDIAN_STATES.map((st) => (
              <option key={st.id} value={st.name}>
                {st.name}
              </option>
            ))}
          </select>
          <select
            value={filterState.categoryFilter}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528] bg-[#FAF6ED]"
          >
            {CATEGORIES_REGISTRY.slice(0, 14).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1">
            {(['all', 'visited', 'wishlist'] as const).map((st) => {
              const isActiveBtn =
                st === 'all'
                  ? isFilteredActive && filterState.statusFilter === 'all'
                  : isFilteredActive && filterState.statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleStatusButton(st)}
                  className={`flex-1 py-1.5 rounded-xl text-[11px] font-bold capitalize cursor-pointer ${
                    isActiveBtn
                      ? 'bg-[#0F5B44] text-white'
                      : 'bg-[#FAF6ED] text-[#0B3528] border border-[#E6D9C2]'
                  }`}
                >
                  {st}
                </button>
              );
            })}
          </div>
        </div>

        {/* MapLibre 3D Map Viewport */}
        <div className="relative h-[420px] sm:h-[480px] rounded-3xl overflow-hidden border border-[#E6D9C2] bg-[#0B3528]">
          <div ref={mapContainerRef} className="w-full h-full" />

          {!mapReady && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#0B3528]/80 text-[#FAF6ED] text-xs font-bold pointer-events-none">
              Loading Bharat 3D Map...
            </div>
          )}

          {hoverLabel && (
            <div className="absolute bottom-3 left-3 z-10 px-3 py-1.5 rounded-full bg-[#0B3528]/90 backdrop-blur text-[#FAF6ED] border border-[#D4AF37]/50 text-[11px] font-bold pointer-events-none shadow-md">
              {hoverLabel}
            </div>
          )}

          {/* Top-left Search Suggestions Dropdown (appears only while typing search, before selection) */}
          {filterState.searchQuery.trim() &&
            searchSuggestions.length > 0 &&
            (!selectedDest || selectedDest.name !== filterState.searchQuery) && (
              <div className="absolute top-3 left-3 z-10 max-w-xs bg-white/95 backdrop-blur rounded-2xl border border-[#E6D9C2] shadow-lg p-1.5 space-y-1 max-h-52 overflow-y-auto">
                {searchSuggestions.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => handleSelectSearchResult(d)}
                    className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#FAF6ED] text-xs flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="font-bold text-[#0B3528] truncate">{d.name}</span>
                    <span className="text-[10px] text-[#0F5B44] shrink-0">{d.state}</span>
                  </button>
                ))}
              </div>
            )}

          {/* Top-right Zoom & Reset Controls */}
          <div className="absolute top-3 right-3 flex flex-col gap-1 z-10">
            <button
              type="button"
              aria-label="Zoom In 3D Map"
              onClick={() => mapRef.current?.zoomIn?.()}
              className="w-8 h-8 rounded-xl bg-white/95 text-[#0B3528] flex items-center justify-center shadow-sm cursor-pointer hover:bg-white"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Zoom Out 3D Map"
              onClick={() => mapRef.current?.zoomOut?.()}
              className="w-8 h-8 rounded-xl bg-white/95 text-[#0B3528] flex items-center justify-center shadow-sm cursor-pointer hover:bg-white"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Reset 3D View"
              onClick={handleResetMap}
              className="w-8 h-8 rounded-xl bg-white/95 text-[#0B3528] flex items-center justify-center shadow-sm cursor-pointer hover:bg-white"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Matching Places Strip (shown when 2+ filtered places are visible) */}
        {isFilteredActive && visibleDestinations.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {visibleDestinations.slice(0, 80).map((d) => {
              const active = selectedDest?.id === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setFilterState((prev) => ({ ...prev, selectedDestId: d.id }));
                    setMoreMenuOpen(false);
                    mapRef.current?.easeTo?.({
                      center: [d.coordinates.lng, d.coordinates.lat],
                      zoom: Math.max(mapRef.current?.getZoom?.() || 6.5, 6.8),
                      duration: 450,
                    });
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#0B3528] text-white border-[#0B3528]'
                      : 'bg-[#FAF6ED] text-[#0B3528] border-[#E6D9C2] hover:bg-[#F3EAD8]'
                  }`}
                >
                  {d.shortName || d.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Reference-Styled Bottom Destination Card (shown only when a destination is selected) */}
        {selectedDest && (
          <div ref={selectedCardRef} className="relative rounded-3xl bg-[#FFFDF8] border border-[#E6D9C2] shadow-sm p-3.5 sm:p-4">
            <div className="flex flex-col sm:flex-row gap-3.5 items-stretch">
              <div className="w-full sm:w-32 h-36 sm:h-28 rounded-2xl overflow-hidden bg-[#0B3528] shrink-0 border border-[#E6D9C2]">
                <img
                  src={(() => {
                    void imageVersion;
                    return getEffectiveDestinationImageUrl(selectedDest);
                  })()}
                  alt={selectedDest.name}
                  onError={(e) => {
                    const fb = getCategoryFallbackImage(
                      selectedDest.category,
                      getCanonicalMeta(selectedDest).classification
                    );
                    if (e.currentTarget.src !== fb) e.currentTarget.src = fb;
                  }}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[10.5px] font-black uppercase tracking-wide text-[#0F5B44] truncate">
                      {selectedDest.state} • {selectedDest.category} •{' '}
                      {selectedDest.coordinates.lat.toFixed(4)}° N,{' '}
                      {selectedDest.coordinates.lng.toFixed(4)}° E
                    </p>
                    <button
                      type="button"
                      onClick={() => setDetailModalOpen(true)}
                      className="shrink-0 px-3 py-1 rounded-full bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] text-[11px] font-black text-[#0B3528] flex items-center gap-1 cursor-pointer"
                    >
                      <span>View Details</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  <h4 className="text-base sm:text-lg font-serif font-black text-[#0B3528] leading-snug mt-0.5">
                    {selectedDest.name}
                  </h4>
                  <p className="text-xs text-[#4A5A52] line-clamp-2 leading-relaxed mt-0.5">
                    {selectedDest.summary}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleMark(selectedDest.id, 'visited')}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                        marks.visitedIds.includes(selectedDest.id)
                          ? 'bg-[#DDF3E4] text-[#0B3528] border-[#9AD6B0]'
                          : 'bg-[#FAF6ED] text-[#0B3528] border-[#E6D9C2] hover:bg-[#F3EAD8]'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5B44]" />
                      <span>Visited</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleMark(selectedDest.id, 'wishlist')}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                        marks.wishlistIds.includes(selectedDest.id)
                          ? 'bg-amber-100 text-amber-950 border-amber-300'
                          : 'bg-[#FAF6ED] text-[#0B3528] border-[#E6D9C2] hover:bg-[#F3EAD8]'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>Wishlist</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setRouteStops((prev) =>
                          prev.some((s) => s.id === selectedDest.id) ? prev : [...prev, selectedDest]
                        )
                      }
                      className="px-3.5 py-1.5 rounded-full bg-[#0B3528] hover:bg-[#0F5B44] text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Route className="w-3.5 h-3.5" />
                      <span>Add to Route ({routeStops.length})</span>
                    </button>

                    <span className="px-3 py-1.5 rounded-full bg-[#FAF6ED] border border-[#E6D9C2] text-[11px] font-bold text-[#0B3528] flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-[#0F5B44]" />
                      <span>{memoryCountForDest(selectedDest.name)} Memories</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 relative">
                    <button
                      type="button"
                      onClick={handleShareSelected}
                      aria-label="Share destination"
                      className="w-8 h-8 rounded-full bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] text-[#0B3528] flex items-center justify-center cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMoreMenuOpen((v) => !v)}
                      aria-label="More options"
                      className="w-8 h-8 rounded-full bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] text-[#0B3528] flex items-center justify-center cursor-pointer"
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>

                    {moreMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-30"
                          onClick={() => setMoreMenuOpen(false)}
                          aria-hidden="true"
                        />
                        <div
                          role="menu"
                          className="absolute left-0 sm:left-auto sm:right-0 bottom-10 z-40 w-48 max-w-[calc(100vw-2rem)] rounded-2xl bg-white border border-[#E6D9C2] shadow-xl p-1.5 text-xs space-y-0.5"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => focusDestination(selectedDest)}
                            className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF6ED] font-bold text-[#0B3528] cursor-pointer"
                          >
                            Center on 3D Map
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              setDetailModalOpen(true);
                            }}
                            className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF6ED] font-bold text-[#0B3528] cursor-pointer"
                          >
                            Open Full Details
                          </button>
                          <a
                            role="menuitem"
                            href={`https://www.google.com/maps/search/?api=1&query=${selectedDest.coordinates.lat},${selectedDest.coordinates.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setMoreMenuOpen(false)}
                            className="block w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF6ED] font-bold text-[#0F5B44] cursor-pointer"
                          >
                            Open in Google Maps
                          </a>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              setImagePickerOpen(true);
                            }}
                            className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF6ED] font-bold text-[#0B3528] cursor-pointer flex items-center gap-1.5"
                          >
                            <Camera className="w-3 h-3" />
                            <span>Change Image</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {shareToast && (
              <div className="mt-2 text-[11px] font-bold text-[#0F5B44]">{shareToast}</div>
            )}
          </div>
        )}

        {routeStops.length > 0 && (
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#0B3528]">
              Planned Route: {routeStops.map((s) => s.name).join(' → ')}
              {routeStops.length > 1 && (
                <span className="ml-2 text-[#0F5B44]">
                  (
                  {routeStops
                    .slice(1)
                    .reduce(
                      (sum, stop, idx) =>
                        sum +
                        calculateHaversineKm(
                          routeStops[idx].coordinates.lat,
                          routeStops[idx].coordinates.lng,
                          stop.coordinates.lat,
                          stop.coordinates.lng
                        ),
                      0
                    )
                    .toLocaleString('en-IN')}{' '}
                  km air)
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => setRouteStops([])}
              className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
            >
              Clear Route
            </button>
          </div>
        )}
      </div>

      {/* Full Destination Details Modal */}
      {detailModalOpen && selectedDest && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-lg max-h-[88vh] bg-[#FFFBF2] rounded-3xl border border-[#d4a359]/70 shadow-2xl overflow-hidden flex flex-col">
            <div className="relative h-44 shrink-0 bg-[#0B3528]">
              <img
                src={(() => {
                  void imageVersion;
                  return getEffectiveDestinationImageUrl(selectedDest);
                })()}
                alt={selectedDest.name}
                onError={(e) => {
                  const fb = getCategoryFallbackImage(
                    selectedDest.category,
                    getCanonicalMeta(selectedDest).classification
                  );
                  if (e.currentTarget.src !== fb) e.currentTarget.src = fb;
                }}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <button
                type="button"
                onClick={() => setDetailModalOpen(false)}
                aria-label="Close Destination Details"
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 text-[#0B3528] flex items-center justify-center shadow-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3 left-4 right-4 text-white">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-200">
                  {selectedDest.state} • {selectedDest.category}
                </span>
                <h3 className="text-lg font-serif font-black leading-tight">{selectedDest.name}</h3>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs text-[#192722]">
              <p className="leading-relaxed text-[#3b4d45]">
                {selectedDest.description || selectedDest.summary}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2]">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Coordinates</span>
                  <span className="font-bold text-[#0B3528]">
                    {selectedDest.coordinates.lat.toFixed(4)}°N, {selectedDest.coordinates.lng.toFixed(4)}°E
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2]">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Best Season</span>
                  <span className="font-bold text-[#0B3528]">
                    {selectedDest.bestSeason || selectedDest.bestTimeToVisit || 'Year-round'}
                  </span>
                </div>
              </div>

              {selectedDest.connectivity && (
                <div className="p-3 rounded-xl bg-white border border-[#E6D9C2] space-y-1">
                  <p className="text-[10px] font-black uppercase text-[#0F5B44]">Connectivity</p>
                  {selectedDest.connectivity.air && <p><strong>Air:</strong> {selectedDest.connectivity.air}</p>}
                  {selectedDest.connectivity.rail && <p><strong>Rail:</strong> {selectedDest.connectivity.rail}</p>}
                  {selectedDest.connectivity.road && <p><strong>Road:</strong> {selectedDest.connectivity.road}</p>}
                </div>
              )}

              {(() => {
                const nameLow = selectedDest.name.toLowerCase();
                const verifiedTemple = VERIFIED_TEMPLE_DATABASE.find((t) =>
                  t.matchPatterns.some((p) => nameLow.includes(p))
                );
                if (!verifiedTemple) return null;
                return (
                  <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#D4AF37]/60 space-y-1">
                    <p className="text-[10px] font-black uppercase text-[#0B3528]">
                      Verified Temple Info • {verifiedTemple.officialName}
                    </p>
                    <p><strong>Darshan:</strong> {verifiedTemple.darshanTimings}</p>
                    {verifiedTemple.aartiTimings && <p><strong>Aarti:</strong> {verifiedTemple.aartiTimings}</p>}
                    <p><strong>Dress Code:</strong> {verifiedTemple.dressCodeRules}</p>
                    <p className="text-[10px] text-gray-500">Source: {verifiedTemple.sourceReference}</p>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {selectedDest && (
        <CoverImagePickerModal
          isOpen={imagePickerOpen}
          title="Destination Image"
          currentUrl={getEffectiveDestinationImageUrl(selectedDest)}
          destinationName={selectedDest.name}
          destinationId={selectedDest.id}
          onSelect={() => setImageVersion((v) => v + 1)}
          onRestoreAutomatic={async () => {
            restoreAutomaticDestinationImage(selectedDest.id);
            await discoverDestinationImage(selectedDest, true);
            setImageVersion((v) => v + 1);
          }}
          onClose={() => setImagePickerOpen(false)}
        />
      )}
    </div>
  );
};

export default India3DMapView;
