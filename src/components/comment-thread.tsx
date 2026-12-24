'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { FeltPrompt } from '@/components/community/felt-prompt';
import { ReportList } from '@/components/community/report-list';
import { useQuakeReports } from '@/hooks/use-quake-reports';
import { summarizeReports } from '@/lib/felt';

/** One quake's conversation: report what you felt, read what others felt. */
export function CommentThread({ earthquakeId, heading, firstPage, source = 'quake_page' }: {
  earthquakeId: string;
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
      <FeltPrompt earthquakeId={earthquakeId} source={source} onReported={add} />
      {heading && <h3 className="pt-2 text-lg font-semibold text-white">{heading}</h3>}
      {status === 'loading' && <Loader2 className="h-5 w-5 animate-spin text-neutral-400" aria-label="Loading reports" />}
      {status === 'error' && (
        <p className="text-sm text-neutral-300">
          Couldn&apos;t load reports. <button onClick={retry} className="font-medium text-amber-300 hover:text-amber-200">Try again</button>
        </p>
      )}
      {status === 'ready' && (
        <>
          {summary.felt + summary.notFelt > 0 && (
            <p className="text-sm font-medium text-white">{summary.felt} felt this, {summary.notFelt} didn&apos;t</p>
          )}
          <ReportList reports={reports} now={now} onPosted={add} firstPage={firstPage} />
        </>
      )}
    </div>
  );
}
