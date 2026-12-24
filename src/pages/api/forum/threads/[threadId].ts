import type { APIRoute } from 'astro';
import { getForumThread, getForumPosts } from '@/lib/d1';

// GET /api/forum/threads/:threadId
// ?posts=true  to include posts in the same request (oldest first)
// &limit=  &skip=  page through posts (default 50, max 100); `total` is the full count
export const GET: APIRoute = async ({ request, locals, params }) => {
  const { env } = locals.runtime;
  const { threadId } = params;

  if (!threadId) {
    return Response.json({ error: 'threadId is required' }, { status: 400 });
  }

  try {
    const p = new URL(request.url).searchParams;
    const limit = Math.min(Math.max(parseInt(p.get('limit') || '50') || 50, 1), 100);
    const skip = Math.max(parseInt(p.get('skip') || '0') || 0, 0);

    // Fetching a later page of posts is not another view.
    const thread = await getForumThread(env.DB, threadId, skip === 0);
    if (!thread) {
      return Response.json({ error: 'Thread not found' }, { status: 404 });
    }

    const includePosts = p.get('posts') === 'true';
    if (includePosts) {
      const { posts, total } = await getForumPosts(env.DB, thread.id, { limit, skip });
      return Response.json({ thread, posts, total });
    }

    return Response.json({ thread });
  } catch (err) {
    console.error('[api/forum/threads/:id GET]', err);
    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
};
