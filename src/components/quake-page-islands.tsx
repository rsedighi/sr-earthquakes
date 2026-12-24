'use client';

import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { CommentThread } from '@/components/comment-thread';
import { WeekChart } from '@/components/week-chart';
import { UnitProvider } from '@/lib/unit-context';
import type { Earthquake } from '@/lib/types';

// MapLibre is browser-only and heavy, so load it on the client when needed.
const EarthquakeDetailMap = dynamic(
  () => import('@/components/earthquake-detail-map').then(mod => mod.EarthquakeDetailMap),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full bg-[#121212] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-neutral-500" />
      </div>
    ),
  }
);

// Epicenter map for the server-rendered /earthquake/[id] page.
export function QuakeMapIsland({ earthquake, nearby, className }: { earthquake: Earthquake; nearby: Earthquake[]; className: string }) {
  return (
    <UnitProvider>
      <div className={className}>
        <EarthquakeDetailMap earthquake={earthquake} nearbyEarthquakes={nearby} plain className="h-full" />
      </div>
    </UnitProvider>
  );
}

// "Did you feel it?" reports for the server-rendered /earthquake/[id] page.
export function QuakeCommentsIsland({ earthquakeId, usgsFelt, timestamp }: { earthquakeId: string; usgsFelt: number; timestamp: number }) {
  return <CommentThread earthquakeId={earthquakeId} usgsFelt={usgsFelt} timestamp={timestamp} />;
}

// This week's quakes with this one lit up.
export function QuakeWeekIsland({ earthquake, all }: { earthquake: Earthquake; all: Earthquake[] }) {
  return <WeekChart earthquake={earthquake} all={all} className="" headingClassName="text-2xl font-bold" />;
}
