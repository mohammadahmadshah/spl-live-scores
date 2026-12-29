import type { InningsEvent } from './scoring';

/** What every source sends to `POST /api/matches/:id/scores`. */
export type ScoreUpdate = {
  /** Made up by the sender and the same when it tries again, so nothing counts twice. */
  requestId: string;
  /** Defaults to the innings being played. */
  innings?: 1 | 2;
  /** The side batting. Needed for the first update of a match. */
  team?: string;
  event: InningsEvent | { type: 'undo' };
  /** Take the match over from whoever is scoring it. */
  takeOver?: boolean;
};

export type SourceView = {
  id: number;
  kind: 'scorer' | 'reader';
  name: string;
  status: 'requested' | 'active' | 'off';
};
