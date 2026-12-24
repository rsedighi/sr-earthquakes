'use client';

import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { formatDistanceToNow } from 'date-fns';
import { Check, ChevronDown, Copy, Loader2, Share, X } from 'lucide-react';
import type { Earthquake } from '@/lib/types';
import { getLocationContext } from '@/lib/regions';
import { getMagnitudeColor, getMagnitudeLabel } from '@/lib/analysis';
import { formatDepth, formatDistance, formatPlaceDistance, formatRadius } from '@/lib/units';
import { energyInHomePower, formatCoordinates, magnitudeMeaning, plainPlace, weekRank } from '@/lib/quake-facts';
import { earthquakePagePath } from '@/lib/share-copy';
import { trackAction } from '@/lib/telemetry';
import { useUnits } from '@/lib/unit-context';
import { useShareQuake } from '@/hooks/use-share-quake';
import { getDistanceKm } from './address-search';
import { CommentThread } from './comment-thread';

const EarthquakeDetailMap = dynamic(
  () => import('./earthquake-detail-map').then((mod) => mod.EarthquakeDetailMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[210px] items-center justify-center bg-neutral-950">
        <Loader2 className="h-6 w-6 animate-spin text-neutral-400" />
      </div>
    ),
  },
);

const NEARBY_KM = 25;
const NEARBY_SHOWN = 10;

interface EarthquakeDetailModalProps {
  earthquake: Earthquake;
  onClose: () => void;
  allEarthquakes?: Earthquake[]; // For nearby quakes and the weekly ranking
}

const hasMagnitude = (m: number | null | undefined): m is number => typeof m === 'number' && !isNaN(m);

function pacificTime(timestamp: number): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    // Older quakes come from History, where the year matters.
    ...(Date.now() - timestamp > 180 * 86_400_000 ? { year: 'numeric' } : { timeZoneName: 'short' }),
  }).format(timestamp);
}

/** Quake pop-up: a full-screen sheet on phones, a centered card on larger screens. */
export function EarthquakeDetailModal({ earthquake, onClose, allEarthquakes = [] }: EarthquakeDetailModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { unitSystem } = useUnits();

  useEffect(() => {
    trackAction('earthquake_opened', { source: 'popup' });
  }, [earthquake.id]);

  // Move focus into the dialog, and back to the clicked quake on close.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, []);

  // Esc to close, Tab stays inside, and the page underneath doesn't scroll.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = [...panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), summary, input, select, textarea')]
        .filter((el) => el.getClientRects().length > 0);
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    };

    const { overflow, position, width, top } = document.body.style;
    const scrollY = window.scrollY;
    Object.assign(document.body.style, { overflow: 'hidden', position: 'fixed', width: '100%', top: `-${scrollY}px` });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      Object.assign(document.body.style, { overflow, position, width, top });
      // Another modal underneath may still hold the scroll lock.
      if (position !== 'fixed') window.scrollTo({ top: scrollY, behavior: 'instant' });
    };
  }, [onClose]);

  const onBackdropClick = useCallback((e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  }, [onClose]);

  const nearby = useMemo(
    () => allEarthquakes
      .filter((q) => q.id !== earthquake.id && Math.abs(q.timestamp - earthquake.timestamp) <= 30 * 86_400_000)
      .map((q) => ({ quake: q, km: getDistanceKm(earthquake.latitude, earthquake.longitude, q.latitude, q.longitude) }))
      .filter((q) => q.km <= NEARBY_KM)
      .sort((a, b) => b.quake.timestamp - a.quake.timestamp),
    [allEarthquakes, earthquake],
  );
  const nearbyQuakes = useMemo(() => nearby.slice(0, 50).map((n) => n.quake), [nearby]);
  const rank = useMemo(() => weekRank(earthquake, allEarthquakes, Date.now()), [earthquake, allEarthquakes]);

  const color = getMagnitudeColor(earthquake.magnitude);
  const place = plainPlace(
    getLocationContext(earthquake.latitude, earthquake.longitude, unitSystem).formattedLocation
    || formatPlaceDistance(earthquake.place, unitSystem),
  );
  const depth = plainPlace(formatDepth(earthquake.depth, unitSystem));
  const energy = energyInHomePower(earthquake.magnitude);

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 animate-fade-in sm:p-6"
      onClick={onBackdropClick}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quake-popup-title"
        className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-neutral-900 text-white sm:h-auto sm:max-h-full sm:max-w-xl sm:rounded-2xl sm:border sm:border-white/15"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 py-1.5 pl-5 pr-2">
          <p className="min-w-0 text-sm text-neutral-300">
            {formatDistanceToNow(earthquake.timestamp, { addSuffix: true })} · {pacificTime(earthquake.timestamp)}
          </p>
          <button ref={closeRef} onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-200 hover:bg-white/10 hover:text-white">
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
          <div className="flex items-center gap-4 px-5 pb-5 pt-1">
            <p className="shrink-0 text-6xl font-bold leading-none tracking-tight tabular-nums" style={{ color }}>
              <span className="sr-only">Magnitude </span>
              {hasMagnitude(earthquake.magnitude) ? earthquake.magnitude.toFixed(1) : '–'}
            </p>
            <div className="min-w-0">
              <h2 id="quake-popup-title" className="text-balance text-xl font-semibold leading-tight sm:text-2xl">{place}</h2>
              <p className="mt-1 text-sm text-neutral-300">
                {getMagnitudeLabel(earthquake.magnitude)}. {magnitudeMeaning(earthquake.magnitude)}
              </p>
            </div>
          </div>

          <EarthquakeDetailMap earthquake={earthquake} nearbyEarthquakes={nearbyQuakes} plain className="h-[210px] sm:h-[260px]" />

          <section className="px-5 py-5">
            <h3 className="text-lg font-semibold">Did you feel it?</h3>
            {!!earthquake.felt && (
              <p className="text-sm text-neutral-300">
                {earthquake.felt.toLocaleString('en-US')} {earthquake.felt === 1 ? 'person' : 'people'} told USGS they did
              </p>
            )}
            <div className="mt-3">
              <CommentThread earthquakeId={earthquake.id} heading="What people felt" firstPage={2} source="quake_popup" />
            </div>
          </section>

          <ul className="space-y-4 border-t border-white/10 px-5 py-5">
            <Fact title={`${depth} underground`}>
              {earthquake.depth < 10 ? 'Shallow, so shaking can feel stronger' : earthquake.depth < 30 ? 'A middling depth for California' : 'Deep, so shaking is usually weaker'}
            </Fact>
            {rank && <Fact title={rank}>In the Bay Area</Fact>}
            {energy && <Fact title={energy}>Energy released underground</Fact>}
          </ul>

          {nearby.length > 0 && (
            <Expander title="Nearby quakes" note={`${nearby.length} within ${formatRadius(NEARBY_KM, unitSystem)}`}>
              <ul className="divide-y divide-white/10">
                {nearby.slice(0, NEARBY_SHOWN).map(({ quake, km }) => (
                  <li key={quake.id}>
                    <a href={earthquakePagePath(quake.id)} className="flex min-h-12 items-center gap-3 py-2 text-sm hover:text-white">
                      <span className="w-9 shrink-0 text-lg font-bold tabular-nums" style={{ color: getMagnitudeColor(quake.magnitude) }}>
                        {hasMagnitude(quake.magnitude) ? quake.magnitude.toFixed(1) : '–'}
                      </span>
                      <span className="min-w-0 flex-1 text-neutral-200">{pacificTime(quake.timestamp)}</span>
                      <span className="shrink-0 text-neutral-300">{formatDistance(km, unitSystem)} away</span>
                    </a>
                  </li>
                ))}
              </ul>
            </Expander>
          )}

          <Expander title="Technical details">
            <dl className="space-y-3 text-sm">
              {hasMagnitude(earthquake.magnitude) && <Detail label="Exact magnitude">{earthquake.magnitude.toFixed(2)}</Detail>}
              <Detail label="Location">
                <a className="underline underline-offset-2 hover:text-white" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${earthquake.latitude},${earthquake.longitude}`}>
                  {formatCoordinates(earthquake.latitude, earthquake.longitude)}
                </a>
              </Detail>
              <Detail label="Event ID">{earthquake.id}</Detail>
              <Detail label="Source">
                {earthquake.url
                  ? <a className="underline underline-offset-2 hover:text-white" target="_blank" rel="noopener noreferrer" href={earthquake.url}>View on USGS</a>
                  : 'USGS'}
              </Detail>
            </dl>
          </Expander>
        </div>

        <ShareBar earthquake={earthquake} />
      </div>
    </div>
  );
}

function ShareBar({ earthquake }: { earthquake: Earthquake }) {
  const { copied, share, copyLink, links, track } = useShareQuake({
    id: earthquake.id,
    url: `${window.location.origin}${earthquakePagePath(earthquake.id)}`,
    magnitude: earthquake.magnitude,
    place: earthquake.place,
    timestamp: earthquake.timestamp,
    source: 'popup',
  });

  return (
    <div className="shrink-0 border-t border-white/15 bg-neutral-800/60 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
      <div className="flex gap-2.5">
        <button onClick={() => void share()} className="flex min-h-14 min-w-0 flex-1 items-center justify-center gap-2.5 rounded-2xl bg-emerald-400 px-4 text-lg font-semibold text-emerald-950 hover:bg-emerald-300">
          <Share className="h-5 w-5" aria-hidden="true" />
          Share this earthquake
        </button>
        <button onClick={() => void copyLink()} aria-label="Copy link" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/25 hover:border-white/60">
          {copied ? <Check className="h-5 w-5 text-emerald-300" /> : <Copy className="h-5 w-5" />}
        </button>
      </div>
      <p role="status" className={copied ? 'pt-2 text-center text-sm text-emerald-200' : 'sr-only'}>{copied ? 'Link copied' : ''}</p>
      {/* Phones get these from the system share sheet. */}
      <div className="mt-2 hidden justify-center gap-6 text-sm sm:flex">
        {links.map((l) => (
          <a key={l.method} href={l.href} target="_blank" rel="noopener noreferrer" onClick={() => track(l.method, true)} className="py-1 text-neutral-200 underline-offset-2 hover:text-white hover:underline">
            {l.label.replace('Share on ', '')}
          </a>
        ))}
      </div>
    </div>
  );
}

function Fact({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li>
      <p className="font-semibold">{title}</p>
      <p className="text-sm text-neutral-300">{children}</p>
    </li>
  );
}

function Expander({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <details className="group border-t border-white/10">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 font-semibold [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{title}</span>
        {note && <span className="text-sm font-normal text-neutral-300">{note}</span>}
        <ChevronDown className="h-5 w-5 text-neutral-300 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="px-5 pb-5">{children}</div>
    </details>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-neutral-300">{label}</dt>
      <dd className="min-w-0 text-right text-neutral-100">{children}</dd>
    </div>
  );
}
