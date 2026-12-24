'use client';

import { useEffect, useRef } from 'react';
import type { FeatureCollection, Point } from 'geojson';
import type { GeoJSONSource } from 'maplibre-gl';
import { useMapLibre } from '@/components/map/maplibre';
import { FELT_INTENSITIES, type AreaSummary } from '@/lib/felt';

interface FeltMapProps {
  quake: { id: string; latitude: number; longitude: number };
  areas: AreaSummary[];
  className?: string;
}

function areaColor(area: AreaSummary): string {
  if (area.felt === 0) return FELT_INTENSITIES[0].color;
  const level = Math.round(area.intensity ?? 0);
  return FELT_INTENSITIES.find((i) => i.level === level)?.color ?? '#a3a3a3';
}

function toFeatures(areas: AreaSummary[]): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: areas.map((a) => {
      const count = a.felt + a.notFelt;
      const radius = Math.min(34, 9 + Math.sqrt(count) * 4);
      return {
        type: 'Feature',
        properties: { label: `${a.name} ${count}`, color: areaColor(a), radius, offset: [0, (radius + 3) / 12], count },
        geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
      };
    }),
  };
}

/** Reports grouped by city: bigger circle, more people; color, how strong it felt. */
export default function FeltMap({ quake, areas, className = '' }: FeltMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, maplibre, state } = useMapLibre(
    containerRef,
    { center: [quake.longitude, quake.latitude], zoom: 9.5, scrollZoom: false, cooperativeGestures: true },
    { component: 'felt-map' },
  );

  useEffect(() => {
    if (!map || !maplibre) return;
    const epicenter: FeatureCollection<Point> = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [quake.longitude, quake.latitude] } }],
    };

    if (map.getSource('areas')) {
      (map.getSource('areas') as GeoJSONSource).setData(toFeatures(areas));
      (map.getSource('epicenter') as GeoJSONSource).setData(epicenter);
    } else {
      map.addSource('areas', { type: 'geojson', data: toFeatures(areas) });
      map.addSource('epicenter', { type: 'geojson', data: epicenter });
      map.addLayer({
        id: 'areas', type: 'circle', source: 'areas',
        paint: { 'circle-radius': ['get', 'radius'], 'circle-color': ['get', 'color'], 'circle-opacity': 0.35, 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 1.5 },
      });
      map.addLayer({ id: 'epicenter-ring', type: 'circle', source: 'epicenter', paint: { 'circle-radius': 11, 'circle-opacity': 0, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5, 'circle-stroke-opacity': 0.6 } });
      map.addLayer({ id: 'epicenter', type: 'circle', source: 'epicenter', paint: { 'circle-radius': 4, 'circle-color': '#ffffff' } });
      map.addLayer({
        id: 'area-labels', type: 'symbol', source: 'areas',
        layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': ['get', 'offset'], 'symbol-sort-key': ['-', 0, ['get', 'count']] },
        paint: { 'text-color': '#ffffff', 'text-halo-color': '#0a0a0a', 'text-halo-width': 1.5 },
      });
    }
  }, [map, maplibre, quake.latitude, quake.longitude, areas]);

  // Reframe for a new quake or a newly reporting city, not for every report.
  const areaKey = areas.map((a) => a.name).sort().join('|');
  useEffect(() => {
    if (!map || !maplibre) return;
    const bounds = new maplibre.LngLatBounds([quake.longitude, quake.latitude], [quake.longitude, quake.latitude]);
    for (const a of areas) bounds.extend([a.lon, a.lat]);
    map.fitBounds(bounds, { padding: 56, maxZoom: 10, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, maplibre, quake.id, areaKey]);

  return (
    <div className={`relative overflow-hidden rounded-xl bg-[#121212] ${className}`}>
      <div ref={containerRef} role="img" aria-label="Map of reports by city around the epicenter" style={{ position: 'absolute', inset: 0 }} />
      {state === 'error' && <p className="absolute inset-0 flex items-center justify-center text-sm text-neutral-300">Map unavailable right now</p>}
    </div>
  );
}
