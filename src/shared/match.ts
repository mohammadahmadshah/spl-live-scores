import {
  applyEvent,
  BALLS_PER_OVER,
  type BallEvent,
  chase,
  emptyInnings,
  type InningsEvent,
  type InningsRules,
  type InningsState,
  isLegal,
  matchResult,
  type Result,
  runRate,
  type Side,
} from './scoring';
import type { FinishedMatch } from './standings';

/** What is stored. Everything shown on the site is worked out from this. */
export type MatchRecord = {
  id: string;
  group: string;
  teams: [string, string];
  overs: number;
  /** In batting order. Empty before the match, two at most. */
  innings: { team: string; events: InningsEvent[] }[];
  /** Stream links by team. Usually each side streams its own batting. */
  streams: Record<string, string>;
  superOverWinner?: string;
  noResult?: boolean;
  /** An admin has checked the result. Only then does it count in the table. */
  confirmed?: boolean;
  /** The totals were typed in after the match, so there is no ball by ball. */
  enteredAfter?: boolean;
  /** ISO time. Only when the admin has set one. */
  startsAt?: string;
  /** ISO time of the last score change. */
  updatedAt?: string;
};

export type OverSummary = {
  number: number;
  runs: number;
  wickets: number;
  /** Null when the over was scored as a total. */
  balls: BallEvent[] | null;
  /** The score when the over ended. */
  total: { runs: number; wickets: number };
};

export type InningsView = InningsState & {
  team: string;
  runRate: number | null;
  /** Finished overs whose runs are known. Overs before a late start or a correction are missing. */
  overs: OverSummary[];
};

export type MatchStatus = 'upcoming' | 'live' | 'innings-break' | 'super-over' | 'finished';

export type MatchView = {
  id: string;
  group: string;
  teams: [string, string];
  overs: number;
  status: MatchStatus;
  innings: InningsView[];
  streams: Record<string, string>;
  target: number | null;
  chase: ReturnType<typeof chase>;
  result: (Result & { team: string }) | null;
  noResult: boolean;
  confirmed: boolean;
  enteredAfter: boolean;
  startsAt: string | null;
  /** Measured on the server, so a wrong clock on a phone does not matter. */
  secondsSinceUpdate: number | null;
};

export class MatchError extends Error {}

/** Splits an innings into finished overs, leaving out any whose runs cannot be known. */
export function summariseOvers(events: readonly InningsEvent[], rules: InningsRules) {
  let state = emptyInnings();
  let overs: OverSummary[] = [];
  /** The score when the current over began, or null when that is not known. */
  let start: InningsState | null = state;

  for (const event of events) {
    const before = state;
    state = applyEvent(state, event, rules);
    const atBoundary = state.balls % BALLS_PER_OVER === 0;
    const finishOver = (balls: BallEvent[] | null, from: InningsState) =>
      overs.push({
        number: state.balls / BALLS_PER_OVER,
        runs: state.runs - from.runs,
        wickets: state.wickets - from.wickets,
        balls,
        total: { runs: state.runs, wickets: state.wickets },
      });

    if (event.type === 'ball') {
      if (atBoundary && state.balls > before.balls) {
        if (start) finishOver(state.thisOver, start);
        start = state;
      }
      continue;
    }

    const completed = Math.floor(state.balls / BALLS_PER_OVER);
    const isNextOver =
      start !== null &&
      atBoundary &&
      state.balls === start.balls + BALLS_PER_OVER &&
      state.runs >= start.runs &&
      state.wickets >= start.wickets;
    if (isNextOver && start) {
      finishOver(null, start);
    } else {
      // A correction. Drop overs that no longer agree with the score.
      overs = overs.filter(
        ({ number, total }) =>
          number <= completed &&
          total.runs <= state.runs &&
          total.wickets <= state.wickets &&
          (number < completed || !atBoundary || total.runs === state.runs),
      );
    }
    start = atBoundary ? state : null;
  }
  return { state, overs };
}

/** The number of the over that `thisOver` belongs to. */
export const overNumber = ({ balls, thisOver }: Pick<InningsState, 'balls' | 'thisOver'>) =>
  balls % BALLS_PER_OVER === 0 && thisOver.some(isLegal)
    ? balls / BALLS_PER_OVER
    : Math.floor(balls / BALLS_PER_OVER) + 1;

/** Legal balls still to come in the over that `overNumber` names. */
export const ballsLeftInOver = ({ balls, thisOver }: Pick<InningsState, 'balls' | 'thisOver'>) =>
  balls % BALLS_PER_OVER === 0 && thisOver.some(isLegal)
    ? 0
    : BALLS_PER_OVER - (balls % BALLS_PER_OVER);

function inningsView(
  { team, events }: MatchRecord['innings'][number],
  rules: InningsRules,
): InningsView {
  const { state, overs } = summariseOvers(events, rules);
  return { ...state, team, overs, runRate: runRate(state.runs, state.balls) };
}

export function matchView(record: MatchRecord, now: Date = new Date()): MatchView {
  const [first, second] = record.innings;
  if (record.innings.length > 2) throw new MatchError('A match has two innings.');
  for (const { team } of record.innings) {
    if (!record.teams.includes(team)) throw new MatchError(`${team} is not in this match.`);
  }
  if (record.superOverWinner && !record.teams.includes(record.superOverWinner)) {
    throw new MatchError(`${record.superOverWinner} is not in this match.`);
  }
  if (first && first.team === second?.team) throw new MatchError(`${first.team} cannot bat twice.`);

  const a = first && inningsView(first, { overs: record.overs });
  const target = a?.end ? a.runs + 1 : null;
  if (second && target === null) throw new MatchError('The first innings has not ended.');
  const chaseRules = { overs: record.overs, target: target ?? undefined };
  const b = second && inningsView(second, chaseRules);

  let result: MatchView['result'] = null;
  if (a && b?.end && !record.noResult) {
    const superOver: Side | undefined = record.superOverWinner
      ? record.superOverWinner === a.team
        ? 'first'
        : 'second'
      : undefined;
    const decided = matchResult(a, b, record.overs, superOver);
    result = decided && { ...decided, team: decided.winner === 'first' ? a.team : b.team };
  }

  let status: MatchStatus = 'live';
  if (record.noResult || result) status = 'finished';
  else if (!a) status = 'upcoming';
  else if (b?.end) status = 'super-over';
  else if (a.end && !second?.events.length) status = 'innings-break';

  return {
    id: record.id,
    group: record.group,
    teams: record.teams,
    overs: record.overs,
    status,
    innings: [a, b].filter((innings) => innings !== undefined),
    streams: record.streams,
    target,
    chase: b ? chase(b, chaseRules) : null,
    result,
    noResult: record.noResult ?? false,
    confirmed: record.confirmed ?? false,
    enteredAfter: record.enteredAfter ?? false,
    startsAt: record.startsAt ?? null,
    secondsSinceUpdate: record.updatedAt
      ? Math.max(0, Math.round((now.getTime() - Date.parse(record.updatedAt)) / 1000))
      : null,
  };
}

/** With no change for this long, a live score is probably out of date. */
const STALE_AFTER_SECONDS = 5 * 60;

export const isStale = ({ status }: Pick<MatchView, 'status'>, ageSeconds: number | null) =>
  status === 'live' && ageSeconds !== null && ageSeconds > STALE_AFTER_SECONDS;

/** The confirmed matches, in the form the points table needs. */
export function finishedMatches(views: readonly MatchView[]): FinishedMatch[] {
  return views.flatMap((view): FinishedMatch[] => {
    if (!view.confirmed || view.status !== 'finished') return [];
    if (view.noResult) {
      const [first, second] = view.teams;
      return [{ first, second, overs: view.overs, outcome: 'no-result' }];
    }
    const [a, b] = view.innings;
    if (!a || !b) return [];
    return [
      {
        first: a.team,
        second: b.team,
        overs: view.overs,
        outcome: 'completed',
        totals: [a, b],
        superOverWinner: view.result?.winner,
      },
    ];
  });
}
