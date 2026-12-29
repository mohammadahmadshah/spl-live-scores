import { useEffect, useState } from 'react';

export type ApiState<T> = {
  data: T | null;
  /** When the data arrived, to keep ages ticking between requests. */
  receivedAt: number;
  /** The last request failed. `data` may still hold an older answer. */
  failed: boolean;
  notFound: boolean;
};

/** Loads a path and keeps it fresh while the page is visible. */
export function useApi<T>(path: string, everySeconds: number): ApiState<T> {
  const [state, setState] = useState<ApiState<T>>({
    data: null,
    receivedAt: 0,
    failed: false,
    notFound: false,
  });

  useEffect(() => {
    let timer: number | undefined;
    let controller: AbortController | undefined;

    async function load() {
      window.clearTimeout(timer);
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
        const response = await fetch(path, { signal });
        if (response.status === 404) {
          setState({ data: null, receivedAt: Date.now(), failed: false, notFound: true });
          return;
        }
        if (!response.ok) throw new Error(`${path} answered ${response.status}`);
        const data = (await response.json()) as T;
        setState({ data, receivedAt: Date.now(), failed: false, notFound: false });
      } catch {
        if (request.signal.aborted) return;
        setState((old) => ({ ...old, failed: true }));
      }
      if (!document.hidden) timer = window.setTimeout(load, everySeconds * 1000);
    }

    const onVisibility = () => (document.hidden ? window.clearTimeout(timer) : void load());
    document.addEventListener('visibilitychange', onVisibility);
    void load();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(timer);
      controller?.abort();
    };
  }, [path, everySeconds]);

  return state;
}

/** Seconds since `time`, updated often enough for "12 seconds ago". */
export function useSecondsSince(time: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  return Math.max(0, Math.round((now - time) / 1000));
}
