'use client';

import { useEffect, useRef, useState } from 'react';
import { NOT_FELT, defaultReportText, type FeltReport } from '@/lib/felt';
import { getSavedName, hasReported, postFeltReport } from '@/lib/felt-client';
import { FeltReportForm } from './felt-report-form';

interface FeltPromptProps {
  earthquakeId: string;
  /** Other ids for the same quake, so a repeat visit is recognized. */
  aliases?: string[];
  source: string;
  onReported: (report: FeltReport) => void;
  onOpenChange?: (open: boolean) => void;
}

/** "I felt it" opens a short form; "I didn't" is a one-tap tally. */
export function FeltPrompt({ earthquakeId, aliases, source, onReported, onOpenChange }: FeltPromptProps) {
  const [mode, setMode] = useState<'ask' | 'felt' | 'done' | 'tallied'>('ask');
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false); // state updates too late to stop a double tap
  const [error, setError] = useState<string | null>(null);
  const aliasKey = (aliases ?? [earthquakeId]).join(',');

  useEffect(() => {
    setMode(hasReported(aliasKey.split(',')) ? 'done' : 'ask');
    setError(null);
  }, [aliasKey]);

  const change = (next: typeof mode) => {
    setMode(next);
    onOpenChange?.(next === 'felt');
  };

  const tally = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      const report = await postFeltReport(
        { earthquakeId, author: getSavedName(), content: defaultReportText(NOT_FELT), feltIt: false, intensity: NOT_FELT },
        source,
      );
      change('tallied');
      onReported(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't save. Please try again.");
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  if (mode === 'tallied') {
    return (
      <p role="status" className="rounded-xl border border-white/20 px-4 py-3 text-sm text-neutral-200">
        <span className="font-medium text-white">Counted, thanks.</span> You didn&apos;t feel this one.
      </p>
    );
  }

  if (mode === 'done') {
    return (
      <div role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
        <p className="font-medium">Your report is in. Thank you.</p>
        <p className="mt-1">
          <a href="/my-area" className="underline underline-offset-2 hover:text-white">Get an alert</a> when the next one hits near you, or{' '}
          <button onClick={() => change('ask')} className="underline underline-offset-2 hover:text-white">add another report</button>.
        </p>
      </div>
    );
  }

  if (mode === 'ask') {
    return (
      <div>
        <div className="flex flex-wrap gap-3">
          <button onClick={() => change('felt')} className="min-h-12 flex-1 rounded-xl bg-amber-400 px-6 text-base font-semibold text-black hover:bg-amber-300 sm:flex-none">I felt it</button>
          <button onClick={() => void tally()} disabled={sending} className="min-h-12 flex-1 rounded-xl border border-white/25 px-6 text-base font-medium text-white hover:border-white/60 disabled:opacity-60 sm:flex-none">I didn&apos;t</button>
        </div>
        {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
      </div>
    );
  }

  return (
    <FeltReportForm
      earthquakeId={earthquakeId}
      source={source}
      onCancel={() => change('ask')}
      onSubmitted={(report) => {
        change('done');
        onReported(report);
      }}
    />
  );
}
