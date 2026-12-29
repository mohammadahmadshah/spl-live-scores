import type { MatchView } from '../shared/match';

const PING_EVERY = 30_000;
const PONG_WITHIN = 10_000;
const FIRST_RETRY = 1_000;
const LONGEST_RETRY = 60_000;

/**
 * Listens for new scores, for one match or for all of them, and reconnects when the line drops.
 * Returns a function that stops it.
 */
export function listen(
  match: string | undefined,
  { onMatch, onStatus }: { onMatch(match: MatchView): void; onStatus(connected: boolean): void },
): () => void {
  let socket: WebSocket | undefined;
  let ping: number | undefined;
  let deadline: number | undefined;
  let retry: number | undefined;
  let wait = FIRST_RETRY;
  let stopped = false;

  function drop() {
    window.clearInterval(ping);
    window.clearTimeout(deadline);
    const old = socket;
    socket = undefined;
    old?.close();
  }

  function lost() {
    if (stopped || !socket) return;
    drop();
    onStatus(false);
    // A little randomness, so a restart does not bring everyone back in the same second.
    retry = window.setTimeout(connect, wait * (0.5 + Math.random()));
    wait = Math.min(wait * 2, LONGEST_RETRY);
  }

  function connect() {
    const url = new URL('/api/live', window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    if (match) url.searchParams.set('match', match);
    const current = new WebSocket(url);
    socket = current;
    current.onopen = () => {
      if (socket !== current) return;
      wait = FIRST_RETRY;
      onStatus(true);
      // A phone can lose its connection without the browser noticing.
      ping = window.setInterval(() => {
        current.send('ping');
        deadline = window.setTimeout(lost, PONG_WITHIN);
      }, PING_EVERY);
    };
    current.onmessage = ({ data }) => {
      if (socket !== current) return;
      if (data === 'pong') window.clearTimeout(deadline);
      else onMatch((JSON.parse(String(data)) as { match: MatchView }).match);
    };
    current.onclose = () => {
      if (socket === current) lost();
    };
  }

  connect();
  return () => {
    stopped = true;
    window.clearTimeout(retry);
    drop();
  };
}
