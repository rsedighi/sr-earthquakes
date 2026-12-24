'use client';

import { useMemo, useState } from 'react';
import { formatDistance } from 'date-fns';
import { Loader2 } from 'lucide-react';
import { intensityInfo, isDefaultReportText, NOT_FELT, type FeltReport } from '@/lib/felt';
import { getSavedName, postComment, saveName } from '@/lib/felt-client';

export function timeAgo(timestamp: number, now: number): string {
  if (now - timestamp < 60_000) return 'just now';
  return formatDistance(timestamp, now, { addSuffix: true });
}

/** Clock time in the Bay Area, with the day when it wasn't today: "3:23 PM", "Tue 3:23 PM". */
export function clockTime(timestamp: number, now: number): string {
  const format = (options: Intl.DateTimeFormatOptions, at = timestamp) =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', ...options }).format(at).replace(/\u202f/g, ' ');
  const time = format({ hour: 'numeric', minute: '2-digit' });
  const date: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  if (format(date) === format(date, now)) return time;
  return now - timestamp < 6 * 86_400_000 ? `${format({ weekday: 'short' })} ${time}` : `${format(date)}, ${time}`;
}

/** "Light shaking" with its scale color; nothing for plain comments. */
export function StrengthTag({ report }: { report: FeltReport }) {
  const info = intensityInfo(report.intensity);
  if (!info && !report.feltIt) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-neutral-300">
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: info?.color ?? '#a3a3a3' }} aria-hidden="true" />
      {info ? (info.level === NOT_FELT ? 'Not felt' : `${info.label} shaking`) : 'Felt it'}
    </span>
  );
}

interface ReportListProps {
  reports: FeltReport[];
  now: number;
  onPosted: (reply: FeltReport) => void;
  firstPage?: number;
}

const FIRST_PAGE = 5; // keeps the map within reach on a phone
const PAGE = 15;

export function ReportList({ reports, now, onPosted, firstPage = FIRST_PAGE }: ReportListProps) {
  const [visible, setVisible] = useState(firstPage);
  const { told, silent, replies } = useMemo(() => {
    const replies = new Map<string, FeltReport[]>();
    for (const r of reports) {
      if (r.parentId) replies.set(r.parentId, [r, ...(replies.get(r.parentId) ?? [])]); // oldest first
    }
    const isSilent = (r: FeltReport) => isDefaultReportText(r.content) && !replies.has(r.id);
    // "I didn't feel it" taps are already in the headline count.
    const top = reports.filter((r) => !r.parentId && !(r.intensity === NOT_FELT && isSilent(r)));
    return { told: top.filter((r) => !isSilent(r)), silent: top.filter(isSilent), replies };
  }, [reports]);

  if (told.length === 0 && silent.length === 0) {
    return <p className="py-6 text-sm text-neutral-400">Nothing shared yet. Even a small rattle is worth a line.</p>;
  }

  return (
    <div>
      <ul className="space-y-3">
        {told.slice(0, visible).map((report) => (
          <ReportItem key={report.id} report={report} replies={replies.get(report.id) ?? []} now={now} onPosted={onPosted} />
        ))}
      </ul>
      {told.length > visible && (
        <button onClick={() => setVisible((v) => v + PAGE)} className="mt-2 min-h-11 text-sm font-medium text-amber-300 hover:text-amber-200">
          Show {Math.min(PAGE, told.length - visible)} more
        </button>
      )}
      {silent.length > 0 && (
        <p className="pt-4 text-sm text-neutral-400">
          {told.length > 0 ? 'Plus ' : ''}{silent.length} {silent.length === 1 ? 'report' : 'reports'} without a comment.
        </p>
      )}
    </div>
  );
}

function Byline({ report, now }: { report: FeltReport; now: number }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span className="text-sm font-medium text-white">{report.author}</span>
      {report.location && <span className="text-xs text-neutral-300">{report.location}</span>}
      <StrengthTag report={report} />
      <time dateTime={new Date(report.createdAt).toISOString()} className="text-xs text-neutral-400">{timeAgo(report.createdAt, now)}</time>
    </div>
  );
}

function ReportItem({ report, replies, now, onPosted }: { report: FeltReport; replies: FeltReport[]; now: number; onPosted: (r: FeltReport) => void }) {
  const [replying, setReplying] = useState(false);
  return (
    <li className="rounded-xl border border-white/10 bg-white/[0.06] px-4 pb-2 pt-3.5">
      <Byline report={report} now={now} />
      {!isDefaultReportText(report.content) && (
        <p className="mt-1.5 max-w-[65ch] whitespace-pre-wrap break-words text-[15px] leading-relaxed text-neutral-200">{report.content}</p>
      )}
      <div className="mt-1 flex gap-4">
        <button onClick={() => setReplying((r) => !r)} aria-expanded={replying} className="py-1.5 text-xs font-medium text-neutral-300 hover:text-white">Reply</button>
        <FlagButton commentId={report.id} />
      </div>
      {replies.length > 0 && (
        <ul className="mt-2 space-y-3 border-l border-white/15 pl-4">
          {replies.map((reply) => (
            <li key={reply.id}>
              <Byline report={reply} now={now} />
              <p className="mt-1 max-w-[65ch] whitespace-pre-wrap break-words text-sm text-neutral-200">{reply.content}</p>
              <FlagButton commentId={reply.id} />
            </li>
          ))}
        </ul>
      )}
      {replying && (
        <ReplyForm
          to={report}
          onCancel={() => setReplying(false)}
          onPosted={(reply) => {
            setReplying(false);
            onPosted(reply);
          }}
        />
      )}
    </li>
  );
}

function FlagButton({ commentId }: { commentId: string }) {
  const [state, setState] = useState<'idle' | 'confirm' | 'done' | 'error'>('idle');
  const flag = async () => {
    const res = await fetch(`/api/comments/flag/${encodeURIComponent(commentId)}`, { method: 'POST' }).catch(() => null);
    setState(res?.ok ? 'done' : 'error');
  };
  if (state === 'done') return <span className="py-1.5 text-xs text-neutral-400">Reported. Thank you.</span>;
  return (
    <button
      onClick={() => (state === 'idle' ? setState('confirm') : void flag())}
      onBlur={() => setState((s) => (s === 'confirm' ? 'idle' : s))}
      className={`py-1.5 text-xs ${state === 'idle' ? 'text-neutral-400 hover:text-white' : 'font-medium text-red-300'}`}
    >
      {state === 'idle' ? 'Report abuse' : state === 'confirm' ? 'Report this as abuse?' : "Didn't send. Try again"}
    </button>
  );
}

function ReplyForm({ to, onPosted, onCancel }: { to: FeltReport; onPosted: (r: FeltReport) => void; onCancel: () => void }) {
  const [name, setName] = useState(getSavedName);
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!content.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const reply = await postComment({ earthquakeId: to.earthquakeId, parentId: to.id, author: name, content: content.trim() });
      if (name.trim()) saveName(name.trim());
      onPosted(reply);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't save. Please try again.");
      setSubmitting(false);
    }
  };

  const field = 'rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-base sm:text-sm text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400';
  return (
    <form onSubmit={submit} className="mt-2 space-y-2">
      <textarea autoFocus aria-label={`Reply to ${to.author}`} value={content} onChange={(e) => setContent(e.target.value)} maxLength={1000} rows={2} placeholder={`Reply to ${to.author}`} className={`${field} w-full resize-y`} />
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} maxLength={50} placeholder="Anonymous" className={`${field} w-36`} />
        <button type="submit" disabled={!content.trim() || submitting} className="flex min-h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-black hover:bg-neutral-200 disabled:opacity-40">
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}Reply
        </button>
        <button type="button" onClick={onCancel} className="min-h-10 px-2 text-sm text-neutral-300 hover:text-white">Cancel</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </form>
  );
}
