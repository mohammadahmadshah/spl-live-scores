import { useCallback, useEffect, useRef, useState } from 'react';
import type { MatchResponse } from '../../shared/api';
import {
  applyEvent,
  emptyInnings,
  type InningsEvent,
  type InningsState,
} from '../../shared/scoring';
import type { ScoreUpdate, ScoringResponse } from '../../shared/updates';
import { listen } from '../liveConnection';
import { RequestError, request } from '../request';

type Waiting = Omit<ScoreUpdate, 'requestId'> & { requestId: string };

/** `lost` is what did not count, in order. */
type Refusal = { message: string; lost: Waiting[] };

const RETRY = 3000;
/** Older than this, the match has moved on without them. */
const KEEP_FOR = 6 * 60 * 60 * 1000;

const queueKey = (id: string) => `waiting-${id}`;

/** Taps that had not arrived when the page was closed or loaded again. */
function readQueue(id: string): Waiting[] {
  try {
    const saved = JSON.parse(localStorage.getItem(queueKey(id)) ?? 'null');
    return saved && Date.now() - saved.at < KEEP_FOR ? saved.taps : [];
  } catch {
    return [];
  }
}

function saveQueue(id: string, taps: Waiting[]) {
  try {
    if (taps.length === 0) localStorage.removeItem(queueKey(id));
    else localStorage.setItem(queueKey(id), JSON.stringify({ at: Date.now(), taps }));
  } catch {
    // Private browsing. They are only lost if the page loads again.
  }
}

/** Loads a match for scoring and sends each tap in order, trying again until it arrives. */
export function useScoring(id: string, token: string | undefined) {
  const [data, setData] = useState<ScoringResponse | null>(null);
  const [failure, setFailure] = useState<RequestError | null>(null);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const [waiting, setWaiting] = useState(() => readQueue(id));
  const [offline, setOffline] = useState(false);
  const queue = useRef(waiting);
  const sending = useRef(false);

  const reload = useCallback(async () => {
    try {
      setData(await request<ScoringResponse>('GET', `/api/scoring/${id}`, undefined, token));
      setFailure(null);
    } catch (error) {
      if (error instanceof RequestError) setFailure(error);
      else throw error;
    }
  }, [id, token]);

  /** A new score does not say who sent it, and somebody else may have taken the match over. */
  const checkScorer = useCallback(async () => {
    try {
      const path = `/api/scoring/${id}`;
      const { scoredBy } = await request<ScoringResponse>('GET', path, undefined, token);
      if (queue.current.length === 0) setData((old) => old && { ...old, scoredBy });
    } catch (error) {
      // The next score asks again.
      if (!(error instanceof RequestError)) throw error;
    }
  }, [id, token]);

  useEffect(() => {
    void reload();
    return listen(id, {
      onMatch: (match) => {
        // While taps are on their way, the answers to them bring the newest score.
        if (queue.current.length > 0) return;
        // News of an earlier ball can arrive late, and must not set the score back.
        setData((old) =>
          old && (match.updatedAt ?? '') >= (old.match.updatedAt ?? '') ? { ...old, match } : old,
        );
        void checkScorer();
      },
      onStatus: (connected) => {
        if (connected && queue.current.length === 0) void reload();
      },
    });
  }, [id, reload, checkScorer]);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    while (queue.current[0]) {
      const [next] = queue.current;
      try {
        const { match } = await request<MatchResponse>(
          'POST',
          `/api/matches/${id}/scores`,
          next,
          token,
        );
        queue.current = queue.current.slice(1);
        setOffline(false);
        setData((old) => old && { ...old, match, scoredBy: { name: 'You', you: true } });
      } catch (error) {
        const status = error instanceof RequestError ? error.status : 0;
        if (status === 0 || status >= 500) {
          // The same request id goes out again, so it cannot count twice.
          setOffline(true);
          await new Promise((done) => setTimeout(done, RETRY));
          continue;
        }
        // Refused. What came after it was tapped on top of a score that does not exist.
        const lost = queue.current;
        setOffline(false);
        queue.current = [];
        setRefused({ message: (error as Error).message, lost });
        await reload();
      }
      saveQueue(id, queue.current);
      setWaiting(queue.current);
    }
    sending.current = false;
  }, [id, token, reload]);

  useEffect(() => {
    void flush();
  }, [flush]);

  const send = useCallback(
    (update: Omit<ScoreUpdate, 'requestId'>) => {
      setRefused(null);
      queue.current = [...queue.current, { ...update, requestId: crypto.randomUUID() }];
      saveQueue(id, queue.current);
      setWaiting(queue.current);
      void flush();
    },
    [id, flush],
  );

  return { data, failure, refused, waiting, offline, send };
}

/** The score with the taps that have not arrived yet already counted. */
export function withWaiting(
  saved: InningsState | undefined,
  waiting: readonly Pick<ScoreUpdate, 'event'>[],
  rules: { overs: number; target?: number },
): InningsState {
  return waiting.reduce<InningsState>((state, { event }) => {
    if (event.type === 'undo' || event.type === 'take-over') return state;
    try {
      return applyEvent(state, event as InningsEvent, rules);
    } catch {
      return state;
    }
  }, saved ?? emptyInnings());
}
