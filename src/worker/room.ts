import { DurableObject } from 'cloudflare:workers';

/**
 * Holds the open pages that watch one match, or the list of all matches, and passes scores on.
 * It sleeps between scores without dropping anyone, which keeps it free.
 */
export class Room extends DurableObject {
  constructor(...args: ConstructorParameters<typeof DurableObject>) {
    super(...args);
    // Answers without waking the room up.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(): Promise<Response> {
    const { 0: page, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: page });
  }

  async publish(message: string): Promise<void> {
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(message);
      } catch {
        // This page has gone. The others still need the score.
      }
    }
  }

  // Pages only listen.
  webSocketMessage(): void {}
}
