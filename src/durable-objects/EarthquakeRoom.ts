/**
 * EarthquakeRoom — single global Durable Object that fans out new earthquake
 * events to all connected WebSocket clients in real-time.
 *
 * Clients connect via GET /api/ws/earthquakes (WebSocket upgrade).
 * The cron worker (Sprint 4) sends messages by calling:
 *   env.EARTHQUAKE_ROOM.getByName('global').broadcast(payload)
 */
import { DurableObject } from 'cloudflare:workers';

interface Env {
  EARTHQUAKE_ROOM: DurableObjectNamespace;
}

export class EarthquakeRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('ping', 'pong'),
    );
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Internal endpoint: cron worker POSTs new earthquake events here
    if (request.method === 'POST' && url.pathname === '/broadcast') {
      const payload = await request.json();
      this.broadcast(payload);
      return new Response('ok');
    }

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

  broadcast(payload: unknown): void {
    const msg = JSON.stringify(payload);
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
