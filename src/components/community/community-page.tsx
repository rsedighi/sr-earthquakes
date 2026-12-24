'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useMyCity } from '@/hooks/use-my-city';
import { useQuakeReports } from '@/hooks/use-quake-reports';
import { getMagnitudeColor } from '@/lib/analysis';
import type { CommunityFeedItem, CommunityOverview, CommunityQuake } from '@/lib/community';
import { FELT_INTENSITIES, NOT_FELT, findCity, isDefaultReportText, summarizeReports, type ReportSummary } from '@/lib/felt';
import { kmBetween } from '@/lib/regions';
import { trackAction } from '@/lib/telemetry';
import { UnitProvider, useUnits } from '@/lib/unit-context';
import { formatDistance, formatPlaceDistance } from '@/lib/units';
import { FeltPrompt } from './felt-prompt';
import { ReportList, StrengthTag, clockTime, timeAgo } from './report-list';

const FeltMap = dynamic(() => import('./felt-map'), {
  ssr: false,
  loading: () => <div className="h-full w-full rounded-xl bg-[#121212]" />,
});

const REFRESH_MS = 60_000;
const NEARBY_KM = 25;

export function CommunityPage({ initial }: { initial: CommunityOverview }) {
  return (
    <UnitProvider>
      <Community initial={initial} />
    </UnitProvider>
  );
}

function Community({ initial }: { initial: CommunityOverview }) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(initial.generatedAt);
  const [failed, setFailed] = useState(false);
  const selectedId = data.selected?.id ?? null;
  const request = useRef(0);

  const load = useCallback(async (quakeId: string | null) => {
    const current = ++request.current;
    try {
      const res = await fetch(`/api/community${quakeId ? `?quake=${encodeURIComponent(quakeId)}` : ''}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const next = (await res.json()) as CommunityOverview;
      if (current !== request.current) return;
      setData(next);
      setNow(Date.now());
      setFailed(false);
    } catch {
      if (current === request.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    setNow(Date.now());
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(clock);
  }, []);

  // Refresh the quake on screen; a newer one is offered, never swapped in mid-read.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load(selectedId);
    }, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load(selectedId);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load, selectedId]);

  useEffect(() => {
    const onBack = () => void load(new URLSearchParams(window.location.search).get('quake'));
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [load]);

  const select = (quakeId: string) => {
    window.history.pushState(null, '', `/community?quake=${encodeURIComponent(quakeId)}`);
    window.scrollTo({ top: 0 });
    void load(quakeId);
  };

  const { featured, selected } = data;
  // Only for a quake that struck while the page was open; the picker covers the rest.
  const newer = featured && selected && !selected.ids.includes(featured.id)
    && featured.timestamp > initial.generatedAt - REFRESH_MS && featured.id !== initial.featured?.id ? featured : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
      <header className="mb-5 sm:mb-6">
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">Did you feel that?</h1>
        <p className="mt-2 max-w-[60ch] text-neutral-300">What people around the Bay Area felt, quake by quake.</p>
      </header>

      {failed && (
        <p role="alert" className="mb-4 rounded-lg border border-white/15 px-4 py-3 text-sm text-neutral-200">
          Couldn&apos;t refresh reports. <button onClick={() => void load(selectedId)} className="font-medium text-amber-300 hover:text-amber-200">Try again</button>
        </p>
      )}

      {newer && (
        <button onClick={() => select(newer.id)} className="mb-4 flex min-h-11 w-full items-center justify-between gap-3 rounded-lg bg-white/10 px-4 py-2 text-left text-sm text-white hover:bg-white/15">
          <span>Another quake just struck: M{newer.magnitude.toFixed(1)}, <Place place={newer.place} /></span>
          <span className="shrink-0 font-medium text-amber-300">Show it</span>
        </button>
      )}

      {data.selected && <QuakePicker quakes={data.recent} selected={data.selected} now={now} onSelect={select} />}

      {data.selected ? (
        <QuakeView key={data.selected.id} quake={data.selected} data={data} now={now} onSelect={select} />
      ) : (
        <p className="text-neutral-300">No quakes on record this week. When the ground moves, reports will show up here.</p>
      )}
    </div>
  );
}

/** Quakes close together are easy to mix up, so people can switch by clock time. */
function QuakePicker({ quakes, selected, now, onSelect }: { quakes: CommunityQuake[]; selected: CommunityQuake; now: number; onSelect: (id: string) => void }) {
  const list = useRef<HTMLUListElement>(null);
  // Keep the chosen quake in view without moving the page.
  useEffect(() => {
    const row = list.current;
    const item = row?.querySelector<HTMLElement>('[aria-pressed="true"]')?.parentElement;
    if (!row || !item) return;
    const { left, right } = item.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    if (left < box.left || right > box.right) row.scrollLeft += left - box.left - 16;
  }, [selected.id]);

  if (quakes.filter((q) => !selected.ids.includes(q.id)).length === 0) return null;
  return (
    <nav aria-label="Recent quakes" className="mb-7 sm:mb-9">
      <p className="mb-2 text-sm font-medium text-white">Which one did you feel?</p>
      <ul ref={list} className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2 [scrollbar-color:rgba(255,255,255,0.2)_transparent] [scrollbar-width:thin]">
        {quakes.map((q) => {
          const current = selected.ids.includes(q.id);
          return (
            <li key={q.id} className="w-48 shrink-0 snap-start scroll-ml-4">
              <button
                onClick={() => onSelect(q.id)}
                aria-pressed={current}
                className={`flex h-full w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left ${current ? 'border-white bg-white/10' : 'border-white/15 hover:border-white/40'}`}
              >
                <span className="text-xl font-bold tabular-nums" style={{ color: getMagnitudeColor(q.magnitude) }}>{q.magnitude.toFixed(1)}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-white">{clockTime(q.timestamp, now)}</span>
                  <span className="block truncate text-xs text-neutral-300">{q.place.replace(/^.* of /, '').replace(/, (CA|California)$/, '')}</span>
                  <span className="block truncate text-xs text-neutral-400">{q.reports === 0 ? 'No reports yet' : q.reports === 1 ? '1 report' : `${q.reports} reports`}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Place({ place }: { place: string }) {
  const { unitSystem } = useUnits();
  return <>{formatPlaceDistance(place, unitSystem).replace(/, (CA|California)$/, '')}</>;
}

function QuakeView({ quake, data, now, onSelect }: { quake: CommunityQuake; data: CommunityOverview; now: number; onSelect: (id: string) => void }) {
  const { unitSystem } = useUnits();
  const { reports, add } = useQuakeReports(quake.id, data.reports);
  const summary = useMemo(() => summarizeReports(reports), [reports]);
  const unplaced = summary.felt - summary.areas.reduce((n, a) => n + a.felt, 0);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-14">
      <div>
        <section aria-labelledby="quake-heading">
          <div className="flex items-start gap-4">
            <p className="text-6xl font-bold leading-none tracking-tight tabular-nums sm:text-7xl" style={{ color: getMagnitudeColor(quake.magnitude) }}>
              <span className="sr-only">Magnitude </span>{quake.magnitude.toFixed(1)}
            </p>
            <div className="pt-1">
              <h2 id="quake-heading" className="text-lg font-semibold leading-snug text-white sm:text-xl"><Place place={quake.place} /></h2>
              <p className="mt-1 text-sm text-neutral-300">
                {timeAgo(quake.timestamp, now)} ({clockTime(quake.timestamp, now)}), {formatDistance(quake.depth, unitSystem)} deep.{' '}
                <a href={`/earthquake/${quake.id}`} className="underline underline-offset-2 hover:text-white">Quake details</a>
              </p>
            </div>
          </div>

          <p className="mt-6 text-xl font-semibold text-white" aria-live="polite">
            {summary.felt > 0 ? (
              <>
                {summary.felt} {summary.felt === 1 ? 'person' : 'people'} felt this
                {summary.notFelt > 0 && <span className="font-normal text-neutral-300">, {summary.notFelt} didn&apos;t</span>}
              </>
            ) : summary.notFelt > 0 ? `${summary.notFelt} ${summary.notFelt === 1 ? 'person' : 'people'} didn't feel this. No one has said they did.`
              : now - quake.timestamp < 3_600_000 ? 'Just happened. Be the first to say what it was like.'
              : 'No one has said they felt this one. Did you?'}
          </p>
          <StrengthBar summary={summary} />

          <div className="mt-6">
            <FeltPrompt earthquakeId={quake.id} aliases={quake.ids} source="community" onReported={add} />
          </div>

          {data.cluster && (
            <p className="mt-6 border-t border-white/10 pt-4 text-sm leading-relaxed text-neutral-300">
              Part of a cluster: {data.cluster.count} quakes struck within {formatDistance(data.cluster.radiusKm, unitSystem, 0)} and {data.cluster.days} days of this one, the largest M{data.cluster.maxMagnitude.toFixed(1)}.
            </p>
          )}
        </section>

        <div className="mt-8">
          <Conversation quake={quake} reports={reports} data={data} now={now} onPosted={add} onSelect={onSelect} />
        </div>
      </div>

      <aside className="space-y-8">
        <div>
          <FeltMap quake={quake} areas={summary.areas} className="h-60 sm:h-80" />
          <p className="mt-2 text-xs text-neutral-400">
            White dot: epicenter. Circles: reports by city, colored by how strong it felt.{' '}
            {summary.areas.length > 0 ? unplaced > 0 && `${unplaced} of ${summary.felt} reports didn't name a city.` : 'None have named a city yet.'}
            {' '}These are personal accounts, not instrument readings.
          </p>
        </div>
        <QuakeList title="Recently reported" quakes={data.quakes} selected={quake} now={now} onSelect={onSelect} />
        <QuakeList title="Most reported, past 30 days" quakes={data.mostReported} selected={quake} now={now} onSelect={onSelect} />
        <p className="text-sm leading-relaxed text-neutral-300">
          This week: {data.week.quakes} quakes recorded and {data.week.reports} {data.week.reports === 1 ? 'report' : 'reports'} from people.{' '}
          <a href="/my-area" className="font-medium text-amber-300 hover:text-amber-200">Get alerts for your area</a>
        </p>
      </aside>
    </div>
  );
}

function StrengthBar({ summary }: { summary: ReportSummary }) {
  const levels = FELT_INTENSITIES.filter((i) => i.level !== NOT_FELT && summary.intensities[i.level]);
  if (levels.length === 0) return null;
  return (
    <div className="mt-3">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        {levels.map((i) => <span key={i.level} style={{ flexGrow: summary.intensities[i.level], backgroundColor: i.color }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-300">
        {levels.map((i) => (
          <li key={i.level} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: i.color }} aria-hidden="true" />
            {i.label} <span className="tabular-nums text-white">{summary.intensities[i.level]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type View = 'quake' | 'all' | 'near';

function Conversation({ quake, reports, data, now, onPosted, onSelect }: {
  quake: CommunityQuake;
  reports: Parameters<typeof ReportList>[0]['reports'];
  data: CommunityOverview;
  now: number;
  onPosted: Parameters<typeof ReportList>[0]['onPosted'];
  onSelect: (id: string) => void;
}) {
  const [view, setView] = useState<View>('quake');
  const { myCity } = useMyCity([]);
  const views: Array<{ id: View; label: string }> = [
    { id: 'quake', label: 'This quake' },
    { id: 'all', label: 'All quakes' },
    ...(myCity ? [{ id: 'near' as const, label: `Near ${myCity.cityName}` }] : []),
  ];

  const feed = view === 'near' && myCity
    ? data.feed.filter(({ report }) => {
        const city = findCity(report.location);
        return city && kmBetween(city.lat, city.lon, myCity.lat, myCity.lon) <= NEARBY_KM;
      })
    : data.feed;

  // A quiet quake still leaves something to read.
  const hasComment = (r: { content: string }) => !isDefaultReportText(r.content);
  const elsewhere = reports.filter(hasComment).length < 5
    ? data.feed.filter(({ report, quake: q }) => hasComment(report) && !quake.ids.includes(q.id)).slice(0, 3)
    : [];

  return (
    <section aria-label="Reports">
      <div className="mb-2 flex gap-5 overflow-x-auto overflow-y-hidden border-b border-white/10" role="group" aria-label="Which reports to show">
        {views.map((v) => (
          <button
            key={v.id}
            aria-pressed={view === v.id}
            onClick={() => setView(v.id)}
            className={`min-h-11 shrink-0 border-b-2 text-sm font-medium ${view === v.id ? 'border-amber-400 text-white' : 'border-transparent text-neutral-300 hover:text-white'}`}
          >
            {v.label}
          </button>
        ))}
      </div>
      {view === 'quake'
        ? (
          <>
            <ReportList key={quake.id} reports={reports} now={now} onPosted={onPosted} />
            {elsewhere.length > 0 && (
              <>
                <h2 className="mt-10 text-sm font-semibold text-white">From other recent quakes</h2>
                <Feed items={elsewhere} now={now} onSelect={onSelect} />
              </>
            )}
          </>
        )
        : <Feed items={feed} now={now} onSelect={onSelect} />}
    </section>
  );
}

function Feed({ items, now, onSelect }: { items: CommunityFeedItem[]; now: number; onSelect: (id: string) => void }) {
  if (items.length === 0) return <p className="py-6 text-sm text-neutral-300">No recent reports near you.</p>;
  return (
    <ul className="divide-y divide-white/10">
      {items.map(({ report, quake }) => (
        <li key={report.id} className="py-4">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-sm font-medium text-white">{report.author}</span>
            {report.location && <span className="text-xs text-neutral-300">{report.location}</span>}
            <StrengthTag report={report} />
            <span className="text-xs text-neutral-400">{timeAgo(report.createdAt, now)}</span>
          </div>
          {!isDefaultReportText(report.content) && <p className="mt-1.5 max-w-[65ch] whitespace-pre-wrap break-words text-[15px] leading-relaxed text-neutral-200">{report.content}</p>}
          <button onClick={() => onSelect(quake.id)} className="mt-1 py-1.5 text-left text-xs font-medium text-amber-300 hover:text-amber-200">
            M{quake.magnitude.toFixed(1)}, <Place place={quake.place} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function QuakeList({ title, quakes, selected, now, onSelect }: { title: string; quakes: CommunityQuake[]; selected: CommunityQuake; now: number; onSelect: (id: string) => void }) {
  if (quakes.length === 0) return null;
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold text-white">{title}</h2>
      <ul className="divide-y divide-white/10">
        {quakes.map((q) => {
          const current = selected.ids.includes(q.id);
          return (
            <li key={q.id}>
              <a
                href={`/community?quake=${encodeURIComponent(q.id)}`}
                aria-current={current ? 'true' : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  trackAction('earthquake_opened', { source: 'community' });
                  onSelect(q.id);
                }}
                className={`-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-white/5 ${current ? 'bg-white/10' : ''}`}
              >
                <span className="w-9 shrink-0 text-lg font-bold tabular-nums" style={{ color: getMagnitudeColor(q.magnitude) }}>{q.magnitude.toFixed(1)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-white"><Place place={q.place} /></span>
                  <span className="block text-xs text-neutral-400">{timeAgo(q.timestamp, now)}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-neutral-300">{q.reports} {q.reports === 1 ? 'report' : 'reports'}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
