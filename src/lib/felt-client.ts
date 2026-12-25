'use client';

import { isDefaultReportText, type FeltReport } from './felt';
import { trackAction } from './telemetry';

const NAME_KEY = 'baytremor_display_name';
const POSTER_KEY = 'baytremor_poster_id';
const REPORTED_KEY = 'baytremor_reported_quakes';

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* storage can be blocked */ }
}

export const getSavedName = () => read(NAME_KEY) ?? '';
export const saveName = (name: string) => write(NAME_KEY, name);

/** A random id sent with posts, so people can block whoever wrote one. */
function posterId(): string {
  const saved = read(POSTER_KEY);
  if (saved) return saved;
  const id = crypto.randomUUID();
  write(POSTER_KEY, id);
  return id;
}

function reportedQuakes(): string[] {
  try { return JSON.parse(read(REPORTED_KEY) ?? '[]') as string[]; } catch { return []; }
}
export const hasReported = (ids: string[]) => reportedQuakes().some((id) => ids.includes(id));

export interface NewComment {
  earthquakeId: string;
  parentId?: string;
  author: string;
  content: string;
  location?: string;
  feltIt?: boolean;
  intensity?: number;
}

/** Save a comment, reply or felt report. Throws with a message fit to show. */
export async function postComment(input: NewComment): Promise<FeltReport> {
  let res: Response;
  try {
    res = await fetch('/api/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, author: input.author.trim() || 'Anonymous', posterId: posterId() }),
    });
  } catch {
    throw new Error("Couldn't reach Bay Tremor. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { comment?: FeltReport; error?: string };
  if (!res.ok || !data.comment) throw new Error(data.error ?? "That didn't save. Please try again.");
  return data.comment;
}

export async function postFeltReport(input: NewComment & { intensity: number }, source: string): Promise<FeltReport> {
  try {
    const report = await postComment(input);
    write(REPORTED_KEY, JSON.stringify([input.earthquakeId, ...reportedQuakes()].slice(0, 100)));
    trackAction('felt_report_submitted', { source, intensity: input.intensity, hasArea: Boolean(input.location), hasNote: !isDefaultReportText(input.content) });
    return report;
  } catch (err) {
    trackAction('felt_report_failed', { source });
    throw err;
  }
}
