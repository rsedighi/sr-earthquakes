import type { APIRoute } from 'astro';
import { clientIp, hashText, rateLimited } from '@/lib/abuse';
import { flagComment } from '@/lib/d1';
import { emailFirstReport } from '@/lib/moderation';

// POST /api/comments/flag/:commentId — report a comment; it is hidden once enough people do.
export const POST: APIRoute = async ({ request, locals, params }) => {
  const { env, ctx } = locals.runtime;
  const { commentId } = params;
  if (!commentId) return Response.json({ error: 'commentId is required' }, { status: 400 });

  const limited = await rateLimited(env, request);
  if (limited) return limited;

  // Hash with the comment id so flags can't be linked across comments.
  const isNew = await flagComment(env.DB, commentId, await hashText(`${commentId}:${clientIp(request)}`));
  if (isNew) ctx.waitUntil(emailFirstReport(env, commentId).catch((err) => console.error('[api/comments/flag] email failed:', err)));
  return Response.json({ success: true });
};
