import type { Change } from './history';
import type { MatchView } from './match';
import type { InningsEvent } from './scoring';
import type { Stage } from './tournament';

/** What every source sends to `POST /api/matches/:id/scores`. */
export type ScoreUpdate = {
  /** Made up by the sender and the same when it tries again, so nothing counts twice. */
  requestId: string;
  /** Defaults to the innings being played. */
  innings?: 1 | 2;
  /** The side batting. Needed for the first update of a match. */
  team?: string;
  /** `take-over` only changes who is scoring, so it needs `takeOver` and leaves the score alone. */
  event: InningsEvent | { type: 'undo' } | { type: 'take-over' };
  /** Take the match over from whoever is scoring it. */
  takeOver?: boolean;
};

export type SourceView = {
  id: number;
  kind: 'scorer' | 'reader';
  name: string;
  status: 'requested' | 'active' | 'off';
  /** Tells people with the same name apart. Says nothing about the private link. */
  code: string;
};

/** What the scoring page and the admin need to know about a match. */
export type ScoringResponse = {
  sample: boolean;
  /** Whether the admin is asking, who may also change a score that is closed to scorers. */
  admin: boolean;
  match: MatchView;
  /** Null when nobody has taken the match over. */
  scoredBy: { name: string; you: boolean } | null;
  /** Full names, in the order of the match's teams. */
  squads: [string[], string[]];
};

export type TeamView = { id: number; name: string; group: string; squad: string[] };
export type TeamInput = Omit<TeamView, 'id'>;

export type FixtureInput = {
  stage: Stage;
  /** A letter in the group stage, "1" or "2" later, empty for the final. */
  group: string;
  teamA: number;
  teamB: number;
  overs: number;
  /** ISO time, or null when it is not known. */
  startsAt: string | null;
  /** Stream links for the innings of each side. */
  streamA: string | null;
  streamB: string | null;
};

export type TotalInput = { team: string; runs: number; wickets: number; balls: number };

/** What only the admin can do to a match. */
export type AdminAction =
  | { type: 'result'; innings: [TotalInput, TotalInput] }
  | { type: 'super-over'; winner: string | null }
  | { type: 'no-result'; value: boolean }
  | { type: 'confirm'; value: boolean }
  /** Stop scoring by hand, so automatic readings can come in again. */
  | { type: 'release' };

export type AdminOverview = { sample: boolean; teams: TeamView[]; sources: SourceView[] };
/** The ids of group matches that no table counts, because a team is in another group. */
export type LeftOutResponse = { matches: string[] };
export type AdminMatch = ScoringResponse & {
  /** Teams of a group match that are in another group, so no table counts it. */
  strays: { name: string; group: string }[];
  fixture: FixtureInput;
  history: { number: number; change: Change; madeBy: string; madeAt: string }[];
};
