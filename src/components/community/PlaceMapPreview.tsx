'use client';

import React, { useEffect, useRef } from 'react';
import { Map as MapLibreMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

interface PlaceMapPreviewProps {
  lat: number;
  lng: number;
  name: string;
}

export const PlaceMapPreview: React.FC<PlaceMapPreviewProps> = ({ lat, lng, name }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!containerRef.current || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    let map: MapLibreMap | null = null;
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: {
          version: 8,
          sources: {
            osm: {
              type: 'raster',
              tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
              tileSize: 256,
              attribution: '© OpenStreetMap contributors',
            },
          },
          layers: [{ id: 'osm-layer', type: 'raster', source: 'osm' }],
        },
        center: [lng, lat],
        zoom: 11,
      });
      new Marker({ color: '#0F5B44' }).setLngLat([lng, lat]).addTo(map);
    } catch {
      // Fallback gracefully if WebGL is unavailable
    }
    return () => {
      map?.remove();
    };
  }, [lat, lng, name]);

  return (
    <div className="relative w-full h-52 rounded-2xl overflow-hidden border border-[#E2D5BD] dark:border-[#1E3B32]">
      <div ref={containerRef} className="w-full h-full" aria-label={`Map of ${name}`} />
      <span className="absolute bottom-1 right-1.5 px-1.5 py-0.5 rounded bg-white/85 text-[9px] text-[#0B3528] font-semibold">
        © OpenStreetMap contributors
      </span>
    </div>
  );
};
