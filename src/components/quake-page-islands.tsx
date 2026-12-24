'use client';

import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { CommentThread } from '@/components/comment-thread';
import { UnitProvider } from '@/lib/unit-context';
import type { Earthquake } from '@/lib/types';

// MapLibre is browser-only and heavy, so load it on the client when needed.
const EarthquakeDetailMap = dynamic(
  () => import('@/components/earthquake-detail-map').then(mod => mod.EarthquakeDetailMap),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[280px] bg-neutral-900/50 rounded-xl flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-neutral-500" />
      </div>
    ),
  }
);

// Epicenter map for the server-rendered /earthquake/[id] page.
export function QuakeMapIsland({ earthquake }: { earthquake: Earthquake }) {
  return (
    <UnitProvider>
      <EarthquakeDetailMap earthquake={earthquake} className="h-[280px]" />
    </UnitProvider>
  );
}

// "Did you feel it?" reports for the server-rendered /earthquake/[id] page.
export function QuakeCommentsIsland({ earthquakeId, usgsFelt, timestamp }: { earthquakeId: string; usgsFelt: number; timestamp: number }) {
  return <CommentThread earthquakeId={earthquakeId} usgsFelt={usgsFelt} timestamp={timestamp} />;
}
