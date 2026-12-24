'use client';

import { useEffect, useState } from 'react';
import { hasReported } from '@/lib/felt-client';
import type { FeltReport } from '@/lib/felt';
import { FeltReportForm } from './felt-report-form';

interface FeltPromptProps {
  earthquakeId: string;
  /** Other ids for the same quake, so a repeat visit is recognized. */
  aliases?: string[];
  source: string;
  onReported: (report: FeltReport) => void;
  onOpenChange?: (open: boolean) => void;
}

/** "I felt it / I didn't" and the short form behind it. */
export function FeltPrompt({ earthquakeId, aliases, source, onReported, onOpenChange }: FeltPromptProps) {
  const [mode, setMode] = useState<'ask' | 'felt' | 'not-felt' | 'done'>('ask');
  const aliasKey = (aliases ?? [earthquakeId]).join(',');

  useEffect(() => {
    setMode(hasReported(aliasKey.split(',')) ? 'done' : 'ask');
  }, [aliasKey]);

  const change = (next: typeof mode) => {
    setMode(next);
    onOpenChange?.(next === 'felt' || next === 'not-felt');
  };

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
      <div className="flex flex-wrap gap-3">
        <button onClick={() => change('felt')} className="min-h-12 flex-1 rounded-xl bg-amber-400 px-6 text-base font-semibold text-black hover:bg-amber-300 sm:flex-none">I felt it</button>
        <button onClick={() => change('not-felt')} className="min-h-12 flex-1 rounded-xl border border-white/25 px-6 text-base font-medium text-white hover:border-white/60 sm:flex-none">I didn&apos;t</button>
      </div>
    );
  }

  return (
    <FeltReportForm
      key={mode}
      earthquakeId={earthquakeId}
      didNotFeel={mode === 'not-felt'}
      source={source}
      onCancel={() => change('ask')}
      onSubmitted={(report) => {
        change('done');
        onReported(report);
      }}
    />
  );
}
