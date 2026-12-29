/** The few Cloudflare types this app uses. The full set clashes with the browser's types. */
declare module 'cloudflare:workers' {
  type State = {
    acceptWebSocket(socket: WebSocket): void;
    getWebSockets(): WebSocket[];
    setWebSocketAutoResponse(pair: unknown): void;
  };
  export class DurableObject {
    constructor(state: State, env: unknown);
    protected ctx: State;
  }
}
declare const WebSocketPair: new () => { 0: WebSocket; 1: WebSocket };
declare const WebSocketRequestResponsePair: new (request: string, response: string) => unknown;
interface ResponseInit {
  webSocket?: WebSocket;
}
