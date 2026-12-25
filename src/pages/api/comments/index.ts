import type { APIRoute } from 'astro';
import { blockedComments, posterHash, rateLimited } from '@/lib/abuse';
import { rejectedPost } from '@/lib/content-filter';
import { NOT_FELT, publicArea } from '@/lib/felt';
import { getComments, createComment, getCommentCountsBatch } from '@/lib/d1';
import type { CommentEvent } from '@/durable-objects/CommentRoom';

type CommentRoomStub = DurableObjectStub & { broadcast(event: CommentEvent): Promise<void> };

// USGS event ids: a network code plus digits/letters, e.g. nc75483591
const EARTHQUAKE_ID = /^[a-z0-9_-]{4,40}$/i;

// GET /api/comments?earthquakeId=xxx
// GET /api/comments?earthquakeIds=xxx,yyy  (batch counts)
export const GET: APIRoute = async ({ request, locals }) => {
  const { env } = locals.runtime;
  const params = new URL(request.url).searchParams;
  const earthquakeId  = params.get('earthquakeId');
  const earthquakeIds = params.get('earthquakeIds');

  if (earthquakeIds) {
    const ids = earthquakeIds.split(',').filter(Boolean);
    const counts = await getCommentCountsBatch(env.DB, ids);
    return Response.json({ counts });
  }

  if (!earthquakeId) {
    return Response.json({ error: 'earthquakeId is required' }, { status: 400 });
  }

  const comments = await getComments(env.DB, earthquakeId, blockedComments(request));
  return Response.json({ comments }, { headers: { 'Cache-Control': 'no-store' } });
};

// POST /api/comments
export const POST: APIRoute = async ({ request, locals }) => {
  const { env } = locals.runtime;
  const limited = await rateLimited(env, request);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const { earthquakeId, parentId, feltIt, intensity } = body;
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const author = text(body.author);
  const content = text(body.content);
  const location = text(body.location);

  if (!earthquakeId || !author || !content) {
    return Response.json({ error: 'earthquakeId, author, and content are required' }, { status: 400 });
  }
  if (typeof earthquakeId !== 'string' || !EARTHQUAKE_ID.test(earthquakeId)) {
    return Response.json({ error: 'Invalid earthquakeId' }, { status: 400 });
  }
  if (author.length > 50) {
    return Response.json({ error: 'Author name too long (max 50 chars)' }, { status: 400 });
  }
  if (content.length > 1000) {
    return Response.json({ error: 'Comment too long (max 1000 chars)' }, { status: 400 });
  }
  if (location.length > 80) {
    return Response.json({ error: 'Location too long (max 80 chars)' }, { status: 400 });
  }
  const rejected = rejectedPost(author, content, location);
  if (rejected) return Response.json({ error: rejected }, { status: 422 });
  if (intensity != null && !(Number.isInteger(intensity) && (intensity as number) >= 1 && (intensity as number) <= 6)) {
    return Response.json({ error: 'intensity must be a whole number from 1 to 6' }, { status: 400 });
  }
  const level = (intensity as number | null | undefined) ?? undefined;

  const comment = await createComment(env.DB, {
    earthquakeId,
    parentId: typeof parentId === 'string' && parentId ? parentId : undefined,
    author,
    content,
    location: publicArea(location) ?? undefined,
    // A strength rating settles it; older clients only send feltIt.
    feltIt: level ? level > NOT_FELT : feltIt === true,
    intensity: level,
    poster: await posterHash(body.posterId),
  });

  // Broadcast to CommentRoom DO for real-time updates
  try {
    const stub = env.COMMENT_ROOM.getByName(earthquakeId) as unknown as CommentRoomStub;
    await stub.broadcast({ type: 'created', comment: comment as unknown as Record<string, unknown> });
  } catch {
    // Non-fatal — WS broadcast failure doesn't block the response
  }

  return Response.json({ comment }, { status: 201 });
};
