'use client';

import { FELT_INTENSITIES, NOT_FELT, type ReportSummary } from '@/lib/felt';

/** One headline count for everyone who felt it: Bay Tremor reports plus USGS's. */
export function FeltSummary({ summary, usgsFelt, timestamp, now }: {
  summary: ReportSummary;
  usgsFelt: number;
  timestamp?: number;
  now: number;
}) {
  const felt = summary.felt + usgsFelt;
  return (
    <div>
      <p className="text-xl font-semibold text-white" aria-live="polite">
        {felt > 0 ? (
          <>
            {felt.toLocaleString('en-US')} {felt === 1 ? 'person' : 'people'} felt this
            {summary.notFelt > 0 && <span className="font-normal text-neutral-300">, {summary.notFelt} didn&apos;t</span>}
          </>
        ) : summary.notFelt > 0 ? `${summary.notFelt} ${summary.notFelt === 1 ? 'person' : 'people'} didn't feel this. No one has said they did.`
          : timestamp && now - timestamp < 3_600_000 ? 'Just happened. Be the first to say what it was like.'
          : 'No one has said they felt this one. Did you?'}
      </p>
      {usgsFelt > 0 && (
        <p className="mt-1 text-xs text-neutral-400">
          {summary.felt === 0 ? 'Reported to USGS.' : `Includes ${usgsFelt.toLocaleString('en-US')} reported to USGS.`}
        </p>
      )}
      <StrengthBar summary={summary} labelled={usgsFelt > 0} />
    </div>
  );
}

/** `labelled` says whose reports these are, when the headline counts more people. */
function StrengthBar({ summary, labelled }: { summary: ReportSummary; labelled: boolean }) {
  const levels = FELT_INTENSITIES.filter((i) => i.level !== NOT_FELT && summary.intensities[i.level]);
  if (levels.length === 0) return null;
  return (
    <div className="mt-3">
      {labelled && <p className="mb-2 text-sm text-neutral-300">How strong it felt to Bay Tremor visitors</p>}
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
