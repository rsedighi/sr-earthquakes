'use client';

import { useMemo } from 'react';
import { ChevronRight, Flame } from 'lucide-react';
import { findActiveSwarm } from '@/lib/swarm-link';
import type { Earthquake } from '@/lib/types';

const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'long' });

/** One line to the swarm on the History page, only while one is going. */
export function SwarmLink({ earthquakes }: { earthquakes: Earthquake[] }) {
  const swarm = useMemo(() => findActiveSwarm(earthquakes), [earthquakes]);
  if (!swarm) return null;
  return (
    <a href={swarm.href} className="card flex min-h-11 items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.05]">
      <Flame className="h-5 w-5 flex-shrink-0 text-amber-300" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-white">Earthquake swarm near {swarm.place}</span>
        <span className="block text-xs text-neutral-400">
          {swarm.count} quakes since {weekday.format(swarm.since)}, largest M{swarm.peak.toFixed(1)}
        </span>
      </span>
      <span className="flex flex-shrink-0 items-center gap-1 text-sm font-medium text-amber-300">
        See it <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </span>
    </a>
  );
}
