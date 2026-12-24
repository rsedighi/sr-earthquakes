'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Earthquake } from '@/lib/types';
import { getMagnitudeColor } from '@/lib/analysis';
import { weekRank } from '@/lib/quake-facts';
import { clockTime } from '@/components/community/report-list';

const DAY = 86_400_000;
const H = 150;
const PAD = { left: 30, right: 12, top: 12, bottom: 24 };

const weekday = (t: number) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short' }).format(t);

/** This week's quakes by time and size, with one lit up. Nothing for older quakes or thin data. */
export function WeekChart({ earthquake, all, className = 'border-t border-white/10 px-5 py-5', headingClassName = 'text-lg font-semibold' }: {
  earthquake: Earthquake;
  all: Earthquake[];
  className?: string;
  headingClassName?: string;
}) {
  const [now] = useState(() => Date.now());
  const frame = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(340); // drawn at real size, so labels stay readable on phones
  const [picked, setPicked] = useState<Earthquake | null>(null);
  const rank = useMemo(() => weekRank(earthquake, all, now), [earthquake, all, now]);
  const others = useMemo(
    () => all.filter((q) => q.id !== earthquake.id && q.timestamp >= now - 7 * DAY && Number.isFinite(q.magnitude)),
    [all, earthquake.id, now],
  );
  const visible = rank !== null;
  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [visible]);
  if (!rank) return null;

  const top = Math.max(4, Math.ceil(Math.max(earthquake.magnitude, ...others.map((q) => q.magnitude))));
  const x = (t: number) => PAD.left + ((t - (now - 7 * DAY)) / (7 * DAY)) * (W - PAD.left - PAD.right);
  const y = (m: number) => H - PAD.bottom - (Math.max(0, m) / top) * (H - PAD.top - PAD.bottom);
  const step = top > 5 ? 2 : 1;
  const lines = Array.from({ length: Math.floor(top / step) }, (_, i) => (i + 1) * step);
  const color = getMagnitudeColor(earthquake.magnitude);
  const shown = picked ?? earthquake;

  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const py = ((e.clientY - box.top) / box.height) * H;
    const distance = (q: Earthquake) => Math.hypot(x(q.timestamp) - px, y(q.magnitude) - py);
    const nearest = [earthquake, ...others].reduce((a, b) => (distance(b) < distance(a) ? b : a));
    setPicked(distance(nearest) <= 28 ? nearest : null);
  };

  return (
    <section className={className}>
      <h3 className={headingClassName}>{rank}</h3>
      <p className="mt-0.5 text-sm tabular-nums text-neutral-300">
        {shown.id === earthquake.id ? 'This quake' : 'Another quake'}: M{shown.magnitude.toFixed(1)}, {clockTime(shown.timestamp, now)}
      </p>
      <div ref={frame} className="mt-3">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${rank}. Each dot is a Bay Area quake from the past seven days, placed by time and magnitude.`}
          width={W}
          height={H}
          className="block max-w-full touch-pan-y"
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={() => setPicked(null)}
        >
          {lines.map((m) => (
            <g key={m}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(m)} y2={y(m)} stroke="white" strokeOpacity="0.08" />
              <text x={0} y={y(m) + 4} fontSize="12" className="fill-neutral-400">M{m}</text>
            </g>
          ))}
          {[6, 4, 2, 0].map((d) => (
            <text key={d} x={d === 0 ? W - PAD.right : x(now - d * DAY)} y={H - 4} fontSize="12" textAnchor={d === 0 ? 'end' : 'middle'} className="fill-neutral-400">
              {d === 0 ? 'Now' : weekday(now - d * DAY)}
            </text>
          ))}
          {others.map((q) => (
            <circle key={q.id} cx={x(q.timestamp)} cy={y(q.magnitude)} r="4" className="fill-neutral-400 stroke-neutral-900" fillOpacity="0.55" strokeWidth="1" />
          ))}
          {picked && picked.id !== earthquake.id && (
            <circle cx={x(picked.timestamp)} cy={y(picked.magnitude)} r="6" className="fill-white stroke-neutral-900" strokeWidth="2" />
          )}
          <line x1={x(earthquake.timestamp)} x2={x(earthquake.timestamp)} y1={y(earthquake.magnitude)} y2={y(0)} stroke={color} strokeOpacity="0.5" strokeWidth="2" />
          <circle cx={x(earthquake.timestamp)} cy={y(earthquake.magnitude)} r="8" fill={color} className="stroke-neutral-900" strokeWidth="2" />
        </svg>
      </div>
    </section>
  );
}
