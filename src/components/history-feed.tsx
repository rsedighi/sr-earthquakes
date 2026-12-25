'use client';

import { quakeLine } from '@/lib/quake-place';
import { useState, useCallback, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { formatDistanceToNow } from 'date-fns';
import { Activity, Clock, MapPin, Flame } from 'lucide-react';
import type { Earthquake } from '@/lib/types';
import { getMagnitudeColor } from '@/lib/analysis';
import { UnitProvider, useUnits } from '@/lib/unit-context';
import { formatDepthDeep, formatPlaceDistance } from '@/lib/units';
import { trackAction } from '@/lib/telemetry';
import { fromRegionHistory, type RegionHistory } from '@/lib/quake-rows';
import { linkedRegion } from '@/lib/swarm-link';

const HistoricalSwarms = dynamic(
  () => import('@/components/historical-swarms').then(mod => mod.HistoricalSwarms),
  { ssr: false, loading: () => <SwarmAnalysisSkeleton /> }
);

export interface SerializedEarthquake {
  id: string;
  magnitude: number;
  place: string;
  timestamp: number;
  latitude: number;
  longitude: number;
  depth: number;
  felt: number | null;
  significance: number;
  url: string;
  region: string;
}

interface HistoryFeedProps {
  initialData: SerializedEarthquake[];
  totalCount: number;
}

export function HistoryFeed(props: HistoryFeedProps) {
  return (
    <UnitProvider>
      <HistoryFeedInner {...props} />
    </UnitProvider>
  );
}

function HistoryFeedInner({ initialData, totalCount }: HistoryFeedProps) {
  const { unitSystem } = useUnits();
  // Each region arrives once, when it is first looked at.
  const [quakes, setQuakes] = useState<Earthquake[]>([]);
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(new Set());
  const [region, setRegion] = useState('');
  const [failed, setFailed] = useState(false);
  const requested = useRef(new Set<string>());

  const loadRegion = useCallback(async (id: string) => {
    setRegion(id);
    setFailed(false);
    if (requested.current.has(id)) return;
    requested.current.add(id);
    const startedAt = performance.now();
    try {
      void import('@/components/historical-swarms'); // fetch the view alongside its data
      const res = await fetch(`/api/earthquakes/region/${id}`);
      if (!res.ok) throw new Error('Failed to fetch');
      const rows = fromRegionHistory(await res.json() as RegionHistory, id);
      setQuakes((current) => [...current, ...rows]);
      setLoaded((current) => new Set(current).add(id));
      trackAction('history_archive_loaded', { rows: rows.length }, Math.round(performance.now() - startedAt));
    } catch (error) {
      console.error('Failed to load swarm data');
      trackAction('history_archive_failed', { message: error instanceof Error ? error.message : 'unknown' });
      requested.current.delete(id);
      setFailed(true);
    }
  }, []);

  const swarmsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!swarmsRef.current) return;
    // A link to a swarm can't wait for the browser to finish scrolling to it.
    if (window.location.hash === '#swarms') {
      swarmsRef.current.scrollIntoView({ behavior: 'instant' });
      void loadRegion(linkedRegion());
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void loadRegion(linkedRegion());
    }, { rootMargin: '200px' });
    observer.observe(swarmsRef.current);
    return () => observer.disconnect();
  }, [loadRegion]);

  const retry = (
    <div className="py-8 text-center">
      <p className="mb-3 text-sm text-neutral-300">Couldn&apos;t load the swarms.</p>
      <button
        onClick={() => loadRegion(region)}
        className="inline-flex items-center gap-2 px-5 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-sm text-neutral-300 hover:text-white transition-colors"
      >
        <Flame className="w-4 h-4" />
        Try again
      </button>
    </div>
  );
  const waiting = failed && !loaded.has(region) ? retry : <SwarmAnalysisSkeleton />;

  return (
    <div className="space-y-8">
      <section ref={swarmsRef} id="swarms" className="scroll-mt-20 pt-8">
        {loaded.size > 0
          ? <HistoricalSwarms earthquakes={quakes} onRegionChange={loadRegion} pending={loaded.has(region) ? undefined : waiting} />
          : waiting}
      </section>

      {/* Server-rendered top 25 — visible without JS */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Activity className="w-5 h-5 text-neutral-500" />
            Recent Earthquakes
          </h2>
          <span className="text-sm text-neutral-500">
            Showing 25 of {totalCount.toLocaleString()}
          </span>
        </div>

        <div className="space-y-2">
          {initialData.map(eq => (
            <a
              key={eq.id}
              href={eq.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 sm:gap-4 p-3 sm:p-4 bg-white/[0.02] hover:bg-white/[0.05] rounded-xl border border-white/5 transition-colors group"
            >
              <div
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center text-sm sm:text-base font-bold flex-shrink-0"
                style={{
                  backgroundColor: getMagnitudeColor(eq.magnitude) + '20',
                  color: getMagnitudeColor(eq.magnitude),
                  border: `1.5px solid ${getMagnitudeColor(eq.magnitude)}30`,
                }}
              >
                {(eq.magnitude ?? 0).toFixed(1)}
              </div>

              <div className="flex-1 min-w-0">
                <div className="text-sm sm:text-base text-neutral-200 group-hover:text-white transition-colors">
                  {quakeLine(eq, unitSystem)}
                </div>
                <div className="flex items-center gap-3 mt-1 text-xs text-neutral-500">
                  <time
                    dateTime={(() => {
                      try {
                        return new Date(eq.timestamp).toISOString();
                      } catch {
                        return '';
                      }
                    })()}
                    className="flex items-center gap-1"
                    suppressHydrationWarning
                  >
                    <Clock className="w-3 h-3" />
                    {(() => {
                      try {
                        return formatDistanceToNow(new Date(eq.timestamp), { addSuffix: true });
                      } catch {
                        return 'recently';
                      }
                    })()}
                  </time>
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {formatDepthDeep(eq.depth, unitSystem)}
                  </span>
                  {eq.felt != null && eq.felt > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-white/10 text-neutral-300">
                      {eq.felt} felt
                    </span>
                  )}
                </div>
              </div>

              <div className="hidden sm:block text-xs text-neutral-500 px-2 py-1 bg-white/5 rounded-lg flex-shrink-0 capitalize">
                {eq.region.replace(/-/g, ' ')}
              </div>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}

function SwarmAnalysisSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-white/10 flex-shrink-0" />
        <div className="space-y-2 flex-1">
          <div className="h-6 bg-white/10 rounded w-1/3" />
          <div className="h-4 bg-white/5 rounded w-1/2" />
        </div>
      </div>
      <div className="flex gap-4">
        <div className="h-12 bg-white/5 rounded-xl w-48" />
        <div className="h-12 bg-white/5 rounded-xl w-40" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[1, 2, 3, 4, 5].map(i => (
          <div key={i} className="h-24 bg-white/5 rounded-xl border border-white/5" />
        ))}
      </div>
      <div className="h-96 bg-white/5 rounded-xl border border-white/10 mt-6" />
    </div>
  );
}
