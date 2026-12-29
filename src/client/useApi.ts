import { useEffect, useRef, useState } from 'react';
import type { MatchView } from '../shared/match';
import { listen } from './liveConnection';

export type ApiState<T> = {
  data: T | null;
  /** When the data arrived, to keep ages ticking between requests. */
  receivedAt: number;
  /** The last request failed. `data` may still hold an older answer. */
  failed: boolean;
  notFound: boolean;
};

type Live<T> = {
  /** Listen to one match, or to all of them. */
  match?: string;
  /** Puts a new version of a match into the data. */
  merge(data: T, match: MatchView): T;
};

/** While scores arrive by themselves, a rare request catches anything that was missed. */
const CHECK_WHILE_LIVE = 5 * 60;

const EMPTY = { data: null, receivedAt: 0, failed: false, notFound: false };

/** Loads a path and keeps it fresh while the page is visible: live if it can, by asking if not. */
export function useApi<T>(path: string, everySeconds: number, live?: Live<T>): ApiState<T> {
  const [state, setState] = useState<ApiState<T>>(EMPTY);
  const merge = useRef(live?.merge);
  merge.current = live?.merge;
  const isLive = live !== undefined;
  const match = live?.match;

  useEffect(() => {
    let timer: number | undefined;
    let controller: AbortController | undefined;
    let stopListening: (() => void) | undefined;
    let connected = false;
    let gone = false;
    let loadedAt = 0;

    async function load() {
      window.clearTimeout(timer);
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
        const response = await fetch(path, { signal });
        if (response.status === 404) {
          gone = true;
          stopListening?.();
          setState({ ...EMPTY, receivedAt: Date.now(), notFound: true });
          return;
        }
        if (!response.ok) throw new Error(`${path} answered ${response.status}`);
        const data = (await response.json()) as T;
        loadedAt = Date.now();
        setState({ data, receivedAt: Date.now(), failed: false, notFound: false });
      } catch {
        if (request.signal.aborted) return;
        setState((old) => ({ ...old, failed: true }));
      }
      schedule();
    }

    function schedule() {
      window.clearTimeout(timer);
      if (document.hidden || gone) return;
      timer = window.setTimeout(load, (connected ? CHECK_WHILE_LIVE : everySeconds) * 1000);
    }

    function start() {
      if (gone) return;
      void load();
      if (!isLive) return;
      stopListening?.();
      stopListening = listen(match, {
        onStatus(now) {
          const reconnected = now && !connected;
          connected = now;
          // Something may have changed while nobody was listening.
          if (reconnected && Date.now() - loadedAt > 5000) void load();
          else schedule();
        },
        onMatch(fresh) {
          setState((old) => {
            if (!old.data || !merge.current) return old;
            // Ages count from when the page's data arrived, so this one starts below zero.
            const offset = (Date.now() - old.receivedAt) / 1000;
            const age = fresh.secondsSinceUpdate;
            const secondsSinceUpdate = age === null ? null : age - offset;
            const data = merge.current(old.data, { ...fresh, secondsSinceUpdate });
            return { ...old, data, failed: false };
          });
        },
      });
    }

    function stop() {
      window.clearTimeout(timer);
      controller?.abort();
      stopListening?.();
      stopListening = undefined;
      connected = false;
    }

    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVisibility);
    start();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [path, everySeconds, isLive, match]);

  return state;
}

/** Seconds since `time`, updated often enough for "12 seconds ago". */
export function useSecondsSince(time: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  // The clock only moves every few seconds, so something newer than it is brand new.
  return Math.max(0, (now - time) / 1000);
}

/** How old a match's score is, or null if it has none. */
export const ageOf = ({ secondsSinceUpdate }: MatchView, sinceReceived: number) =>
  secondsSinceUpdate === null ? null : Math.max(0, Math.round(secondsSinceUpdate + sinceReceived));
