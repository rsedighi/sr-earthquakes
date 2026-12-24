/**
 * CommentRoom — one Durable Object instance per earthquake (keyed by quakeId).
 * Broadcasts comment create/update/delete events to connected clients.
 *
 * Clients connect via GET /api/ws/comments/[id] (WebSocket upgrade).
 * API routes post comment mutations by calling stub.broadcast(event).
 */
import { DurableObject } from 'cloudflare:workers';

interface Env {
  COMMENT_ROOM: DurableObjectNamespace;
}

export type CommentEvent =
  | { type: 'created';  comment: Record<string, unknown> }
  | { type: 'liked';    commentId: string; likes: number }
  | { type: 'deleted';  commentId: string };

export class CommentRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('ping', 'pong'),
    );
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (message === 'ping') ws.send('pong');
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    // Complete the close handshake so the client isn't left waiting.
    ws.close();
  }

  broadcast(event: CommentEvent): void {
    const msg = JSON.stringify(event);
    // Ask the runtime for the sockets: they outlive this object when it hibernates,
    // so a list kept in memory would be empty after an idle period.
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(msg);
      } catch {
        // Socket is already closing.
      }
    }
  }
}
