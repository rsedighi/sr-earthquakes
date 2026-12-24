'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { FeltSummary } from '@/components/community/felt-summary';
import { FeltPrompt } from '@/components/community/felt-prompt';
import { ReportList } from '@/components/community/report-list';
import { useQuakeReports } from '@/hooks/use-quake-reports';
import { isDefaultReportText, summarizeReports } from '@/lib/felt';

/** One quake's conversation: report what you felt, read what others felt. */
export function CommentThread({ earthquakeId, usgsFelt = 0, timestamp, heading, firstPage, source = 'quake_page' }: {
  earthquakeId: string;
  /** People who told USGS they felt it; counted together with the reports here. */
  usgsFelt?: number;
  timestamp?: number;
  heading?: string;
  /** Comments shown before "Show more". */
  firstPage?: number;
  source?: string;
}) {
  const { reports, status, add, retry } = useQuakeReports(earthquakeId);
  const summary = useMemo(() => summarizeReports(reports), [reports]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-4">
      {status === 'ready' && <FeltSummary summary={summary} usgsFelt={usgsFelt} timestamp={timestamp} now={now} />}
      <FeltPrompt earthquakeId={earthquakeId} source={source} onReported={add} />
      {heading && reports.some((r) => !isDefaultReportText(r.content)) && <h3 className="pt-2 text-lg font-semibold text-white">{heading}</h3>}
      {status === 'loading' && <Loader2 className="h-5 w-5 animate-spin text-neutral-400" aria-label="Loading reports" />}
      {status === 'error' && (
        <p className="text-sm text-neutral-300">
          Couldn&apos;t load reports. <button onClick={retry} className="font-medium text-amber-300 hover:text-amber-200">Try again</button>
        </p>
      )}
      {status === 'ready' && (
        <ReportList reports={reports} now={now} onPosted={add} firstPage={firstPage} />
      )}
    </div>
  );
}
