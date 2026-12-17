'use client';

import React, { useEffect, useRef } from 'react';
import { Map as MapLibreMap, Marker, Popup } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { AtlasDestination } from '@/lib/atlas-data';

interface Props {
  places: AtlasDestination[];
  onSelectPlace?: (placeId: string) => void;
}

export function ExploreMapView({ places, onSelectPlace }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const first = places[0];
    const center: [number, number] = first
      ? [first.coordinates.lng, first.coordinates.lat]
      : [78.9629, 20.5937];

    const map = new MapLibreMap({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '&copy; OpenStreetMap contributors',
          },
        },
        layers: [{ id: 'osm-tiles', type: 'raster', source: 'osm' }],
      },
      center,
      zoom: 4.3,
    });

    mapRef.current = map;

    places.slice(0, 30).forEach((p) => {
      const popup = new Popup({ offset: 18 }).setHTML(
        `<div style="font-size:12px;color:#11261E;"><strong>${p.name}</strong><br/><span>${p.state}</span></div>`
      );
      const marker = new Marker({ color: '#0F5B44' })
        .setLngLat([p.coordinates.lng, p.coordinates.lat])
        .setPopup(popup)
        .addTo(map);
      if (onSelectPlace) {
        marker.getElement().addEventListener('click', () => onSelectPlace(p.id));
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [places, onSelectPlace]);

  return (
    <div className="rounded-2xl overflow-hidden border border-[#214539]/30">
      <div ref={containerRef} className="w-full h-80 sm:h-96" />
      <p className="text-[10px] px-3 py-1.5 opacity-70">
        Map data &copy; OpenStreetMap contributors · Free-tier MapLibre GL view
      </p>
    </div>
  );
}
