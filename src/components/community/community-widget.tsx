'use client';

import { useEffect, useState } from 'react';
import type { CommunityOverview } from '@/lib/community';
import { isDefaultReportText } from '@/lib/felt';
import { StrengthTag, timeAgo } from './report-list';

/** Latest reports with something to say, for the dashboard. */
export function CommunityWidget() {
  const [data, setData] = useState<CommunityOverview | null>(null);

  useEffect(() => {
    fetch('/api/community')
      .then((res) => (res.ok ? (res.json() as Promise<CommunityOverview>) : null))
      .then(setData)
      .catch(() => {});
  }, []);

  const items = data?.feed.filter(({ report }) => !isDefaultReportText(report.content)).slice(0, 3) ?? [];
  if (!data || items.length === 0) return null;

  return (
    <section className="card p-4" aria-labelledby="community-widget-heading">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h3 id="community-widget-heading" className="text-sm font-semibold text-white">What people felt</h3>
        <a href="/community" className="text-xs font-medium text-amber-300 hover:text-amber-200">See all reports</a>
      </div>
      <ul className="divide-y divide-white/10">
        {items.map(({ report, quake }) => (
          <li key={report.id}>
            <a href={`/community?quake=${encodeURIComponent(quake.id)}`} className="block py-3 hover:opacity-80">
              <p className="line-clamp-2 text-sm text-neutral-200">{report.content}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2.5 text-xs text-neutral-400">
                <span>M{quake.magnitude.toFixed(1)}</span>
                {report.location && <span>{report.location}</span>}
                <StrengthTag report={report} />
                <span>{timeAgo(report.createdAt, data.generatedAt)}</span>
              </p>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
