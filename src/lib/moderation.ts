// Reported posts: tells the operator, and lists them for /admin/reports.
import { ALERT_FROM } from './monitor';

export interface ReportedPost {
  id: string;
  earthquakeId: string;
  author: string;
  content: string;
  createdAt: number;
  hidden: boolean;
  flags: number;
  lastFlaggedAt: number;
}

export async function getReportedPosts(db: D1Database): Promise<ReportedPost[]> {
  const { results } = await db
    .prepare(`SELECT c.id, c.earthquake_id, c.author, c.content, c.created_at, c.hidden, COUNT(*) AS flags, MAX(f.created_at) AS last_flagged
              FROM comment_flags f JOIN comments c ON c.id = f.comment_id
              GROUP BY c.id ORDER BY last_flagged DESC LIMIT 200`)
    .all<{ id: string; earthquake_id: string; author: string; content: string; created_at: number; hidden: number; flags: number; last_flagged: number }>();
  return results.map((r) => ({
    id: r.id, earthquakeId: r.earthquake_id, author: r.author, content: r.content,
    createdAt: r.created_at, hidden: r.hidden === 1, flags: r.flags, lastFlaggedAt: r.last_flagged,
  }));
}

/** Takes a post down, or puts it back and forgets its reports. */
export async function setPostHidden(db: D1Database, id: string, hidden: boolean): Promise<void> {
  if (hidden) {
    await db.prepare('UPDATE comments SET hidden = 1 WHERE id = ?').bind(id).run();
    return;
  }
  await db.batch([
    db.prepare('UPDATE comments SET hidden = 0 WHERE id = ?').bind(id),
    db.prepare('DELETE FROM comment_flags WHERE comment_id = ?').bind(id),
  ]);
}

/**
 * One email per post, on its first report. The text of the post stays out of it: the admin page has that.
 * Only production has the EMAIL binding.
 */
export async function emailFirstReport(env: Env, commentId: string): Promise<void> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS flags FROM comment_flags WHERE comment_id = ?').bind(commentId).first<{ flags: number }>();
  if (row?.flags !== 1) return;
  if (env.PREVIEW_MODE === '1' || !env.EMAIL || !env.OPS_ALERT_EMAIL) {
    console.error(`[moderation] post ${commentId} was reported, but email is not set up here`);
    return;
  }
  await env.EMAIL.send({
    from: ALERT_FROM,
    to: env.OPS_ALERT_EMAIL,
    subject: '[BayTremor] A post was reported',
    text: 'Someone reported a post. Please review it within 24 hours:\nhttps://baytremor.com/admin/reports',
  });
}
