import { fullName, nameFinder } from './players';
import { type Scorecard, scorecard } from './scorecard';
import {
  applyEvent,
  BALLS_PER_OVER,
  type BallEvent,
  ballRuns,
  chase,
  emptyInnings,
  type InningsEvent,
  type InningsRules,
  type InningsState,
  isLegal,
  matchResult,
  overFits,
  type Result,
  runRate,
  type Side,
} from './scoring';
import type { FinishedMatch } from './standings';
import type { Stage } from './tournament';

/** Facts about a match that the score does not say. Null when nobody entered them. */
export type MatchDetails = {
  ground: string | null;
  toss: { winner: string; chose: 'bat' | 'bowl' } | null;
  playerOfMatch: string | null;
};

/** What is stored. Everything shown on the site is worked out from this. */
export type MatchRecord = {
  id: string;
  /** The group stage unless it says otherwise. */
  stage?: Stage;
  group: string;
  teams: [string, string];
  overs: number;
  /** In batting order. Empty before the match, two at most. */
  innings: { team: string; events: InningsEvent[] }[];
  /** Stream links by team. Usually each side streams its own batting. */
  streams: Record<string, string>;
  /** Full names, in the order of `teams`. */
  squads?: [string[], string[]];
  superOverWinner?: string;
  noResult?: boolean;
  /** An admin has checked the result, which closes the score. It counts before that too. */
  confirmed?: boolean;
  /** The totals were typed in after the match, so there is no ball by ball. */
  enteredAfter?: boolean;
  /** Nothing was scored after those totals, so there is no last ball. */
  endsTypedIn?: boolean;
  /** A scorecard was typed in after the last ball. */
  endsWithCard?: boolean;
  details?: MatchDetails;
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
  /**
   * Finished overs whose runs are known, and the last over even if the innings ended inside it.
   * Overs before a late start or a correction are missing.
   */
  overs: OverSummary[];
  /** Left out of lists of matches. */
  card: Scorecard | null;
};

export type MatchStatus = 'upcoming' | 'live' | 'innings-break' | 'super-over' | 'finished';

export type MatchView = {
  id: string;
  stage: Stage;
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
  /** Undo would take back a tap, and not something that was typed in. */
  canUndo: boolean;
  /** Missing on a match that was saved before there were details. */
  details?: MatchDetails | null;
  startsAt: string | null;
  /** ISO time of the last score change. */
  updatedAt: string | null;
  /** Measured on the server, so a wrong clock on a phone does not matter. */
  secondsSinceUpdate: number | null;
};

const secondsSince = (time: string | null | undefined, now: Date) =>
  time ? Math.max(0, Math.round((now.getTime() - Date.parse(time)) / 1000)) : null;

/** A stored view with its age brought up to date. */
export const withAge = (view: MatchView, now: Date = new Date()): MatchView => ({
  ...view,
  secondsSinceUpdate: secondsSince(view.updatedAt, now),
});

/** Just the scores, for lists and tables. */
export const summaryOf = (view: MatchView): MatchView => ({
  ...view,
  innings: view.innings.map((innings) => ({ ...innings, overs: [], thisOver: [], card: null })),
});

export class MatchError extends Error {}

/**
 * The last ball of an over is often missing: the score bar moves on to the next over before showing
 * it. If only that ball is missing, the change in the score says what it was.
 */
function completeOver(seen: BallEvent[] | null, runs: number, wickets: number): BallEvent[] | null {
  if (!seen) return null;
  const missing = BALLS_PER_OVER - seen.filter(isLegal).length;
  const left = {
    runs: runs - seen.reduce((sum, ball) => sum + ballRuns(ball), 0),
    wickets: wickets - seen.filter((ball) => ball.wicket).length,
  };
  if (missing === 0) return left.runs === 0 && left.wickets === 0 ? seen : null;
  if (missing > 1 || left.runs < 0 || left.runs > 6 || left.wickets < 0 || left.wickets > 1) {
    return null;
  }
  return [
    ...seen,
    { type: 'ball', runs: left.runs, ...(left.wickets === 1 && { wicket: true as const }) },
  ];
}

/** Splits an innings into finished overs, leaving out any whose runs cannot be known. */
export function summariseOvers(events: readonly InningsEvent[], rules: InningsRules) {
  let state = emptyInnings();
  let overs: OverSummary[] = [];
  /** The over in progress. `start` is null when the score at its start is not known. */
  let current = { index: 0, start: { runs: 0, wickets: 0 } as Score | null, seen: [] as Seen };

  const finish = (end: Score, seen: Seen) => {
    const { start, index } = current;
    if (!start) return;
    const runs = end.runs - start.runs;
    const wickets = end.wickets - start.wickets;
    if (runs < 0 || wickets < 0) return;
    overs.push({
      number: index + 1,
      runs,
      wickets,
      balls: completeOver(seen, runs, wickets),
      total: { runs: end.runs, wickets: end.wickets },
    });
  };

  for (const event of events) {
    if (event.type === 'card') continue;
    const before = state;
    state = applyEvent(state, event, rules);
    const index = Math.floor(state.balls / BALLS_PER_OVER);

    if (event.type === 'ball') {
      const seen = current.seen && [...current.seen, event];
      if (index > current.index) {
        finish(state, seen);
        current = { index, start: state, seen: [] };
      } else {
        current = { ...current, seen };
      }
      continue;
    }
    if (event.type === 'end') {
      if (index > current.index) finish(state, current.seen);
      continue;
    }

    const partial = state.balls % BALLS_PER_OVER;
    const known = event.over && overFits(event.over, event) ? event.over : null;
    // At the end of an over the source may still show it in full, or already show the next one.
    const justEnded = partial === 0 && known !== null && known.length > 0;
    const inOver = justEnded || !known ? [] : known;
    let start: Score | null = null;
    if (partial === 0) start = state;
    else if (known) {
      start = {
        runs: state.runs - known.reduce((sum, ball) => sum + ballRuns(ball), 0),
        wickets: state.wickets - known.filter((ball) => ball.wicket).length,
      };
    }

    const forward =
      !event.correction &&
      state.balls >= before.balls &&
      state.runs >= before.runs &&
      state.wickets >= before.wickets;
    if (forward && index === current.index + 1 && start) {
      finish(start, justEnded ? known : current.seen);
    } else if (forward && index === current.index) {
      start ??= current.start;
    } else if (!forward) {
      // Drop overs that no longer agree with the score.
      const limit = start ?? state;
      overs = overs.filter(
        ({ number, total }) =>
          number <= index &&
          total.runs <= limit.runs &&
          total.wickets <= limit.wickets &&
          (number < index || !start || total.runs === start.runs),
      );
    }
    const seen = known || partial === 0 ? inOver : null;
    current = { index, start, seen };
  }

  // The innings can end part way through an over. When it was only said to be over, what happened in
  // that over is not known.
  const { start, seen, index } = current;
  const last = events.findLast(({ type }) => type !== 'card');
  if (state.end && last?.type !== 'end' && start && seen?.length) {
    const runs = state.runs - start.runs;
    const wickets = state.wickets - start.wickets;
    const adds = (list: number[]) => list.reduce((sum, value) => sum + value, 0);
    if (runs === adds(seen.map(ballRuns)) && wickets === seen.filter((b) => b.wicket).length) {
      const total = { runs: state.runs, wickets: state.wickets };
      overs.push({ number: index + 1, runs, wickets, balls: seen, total });
    }
  }
  return { state, overs };
}

type Score = { runs: number; wickets: number };
type Seen = BallEvent[] | null;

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
  squads: { batting: string[]; bowling: string[] },
): InningsView {
  const { state, overs } = summariseOvers(events, rules);
  const card = scorecard(events, rules);
  const named = <T extends { name: string }>(entries: T[], squad: string[]) => {
    const find = nameFinder(squad);
    return entries.map((entry) => ({ ...entry, name: find(entry.name) }));
  };
  const fielding = nameFinder(squads.bowling);
  return {
    ...state,
    team,
    overs,
    runRate: runRate(state.runs, state.balls),
    card: {
      ...card,
      batting: named(card.batting, squads.batting).map((entry) => ({
        ...entry,
        ...(entry.bowler && { bowler: fielding(entry.bowler) }),
        ...(entry.fielder && { fielder: fielding(entry.fielder) }),
      })),
      bowling: named(card.bowling, squads.bowling),
    },
  };
}

/** Nothing once the admin has emptied everything. */
function namedDetails(details: MatchDetails, squads: MatchRecord['squads'] = [[], []]) {
  const { ground, toss, playerOfMatch } = details;
  if (!ground && !toss && !playerOfMatch) return null;
  return { ground, toss, playerOfMatch: playerOfMatch && fullName(playerOfMatch, squads.flat()) };
}

/** Whether the toss agrees with who batted first. It can be saved before anybody has batted. */
export function tossFits({ details, innings }: Pick<MatchView, 'details' | 'innings'>): boolean {
  const [first] = innings;
  if (!details?.toss || !first) return true;
  return (details.toss.winner === first.team) === (details.toss.chose === 'bat');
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

  const squadsFor = (team: string) => {
    const [own = [], other = []] = record.squads ?? [];
    return team === record.teams[0]
      ? { batting: own, bowling: other }
      : { batting: other, bowling: own };
  };
  const a = first && inningsView(first, { overs: record.overs }, squadsFor(first.team));
  if (second && !a?.end)
    throw new MatchError('The first innings has not ended. It needs all its overs or 10 wickets.');
  // Without every final score there is no target and no result.
  const target = a?.end && a.end !== 'not-seen' ? a.runs + 1 : null;
  const chaseRules = { overs: record.overs, target: target ?? undefined };
  const b = second && inningsView(second, chaseRules, squadsFor(second.team));

  let result: MatchView['result'] = null;
  const undecided = a?.end === 'not-seen' || b?.end === 'not-seen';
  if (a && b?.end && !undecided && !record.noResult) {
    const superOver: Side | undefined = record.superOverWinner
      ? record.superOverWinner === a.team
        ? 'first'
        : 'second'
      : undefined;
    const decided = matchResult(a, b, record.overs, superOver);
    result = decided && { ...decided, team: decided.winner === 'first' ? a.team : b.team };
  }

  let status: MatchStatus = 'live';
  if (record.noResult || result || (b?.end && undecided)) status = 'finished';
  else if (!a) status = 'upcoming';
  else if (b?.end) status = 'super-over';
  else if (a.end && !second?.events.length) status = 'innings-break';

  return {
    id: record.id,
    stage: record.stage ?? 'group',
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
    canUndo: record.innings.length > 0 && !record.endsTypedIn && !record.endsWithCard,
    details: record.details ? namedDetails(record.details, record.squads) : null,
    startsAt: record.startsAt ?? null,
    updatedAt: record.updatedAt ?? null,
    secondsSinceUpdate: secondsSince(record.updatedAt, now),
  };
}

/** Why only an admin can change the score, or null while a scorer still can. */
export function closedBecause(
  view: Pick<MatchView, 'confirmed' | 'noResult' | 'result'>,
): string | null {
  if (view.confirmed) return 'The result is confirmed, so only an admin can change it.';
  if (view.noResult) return 'This is marked as no result, so only an admin can change it.';
  if (view.result && 'bySuperOver' in view.result) {
    return 'The super over is decided, so only an admin can change the score.';
  }
  return null;
}

/** Up to here a score is as good as live. A ball and its replay take less than this. */
const FRESH_SECONDS = 2 * 60;
/**
 * Slow sources may only see the score every few minutes, and sometimes miss a turn. Beyond this,
 * nobody is sending scores any more.
 */
const LOST_SECONDS = 20 * 60;

export type Freshness = 'live' | 'behind' | 'lost';

/** How far a score that is still moving can be trusted. */
export function freshness(
  { status }: Pick<MatchView, 'status'>,
  ageSeconds: number | null,
): Freshness {
  if (status !== 'live' || ageSeconds === null || ageSeconds < FRESH_SECONDS) return 'live';
  return ageSeconds < LOST_SECONDS ? 'behind' : 'lost';
}

/** A match named in a note. */
export type MatchName = Pick<MatchView, 'id' | 'teams'>;

/** Results that count already, although no admin has checked them. */
export const unconfirmed = (views: readonly MatchView[]): MatchName[] =>
  views
    .filter((view) => (view.result || view.noResult) && !view.confirmed)
    .map(({ id, teams }) => ({ id, teams }));

/** The matches with a result, confirmed or not, in the form the points table needs. */
export function finishedMatches(views: readonly MatchView[]): FinishedMatch[] {
  return views.flatMap((view): FinishedMatch[] => {
    if (view.noResult) {
      const [first, second] = view.teams;
      return [{ first, second, overs: view.overs, outcome: 'no-result' }];
    }
    const [a, b] = view.innings;
    // Without every final score a match is over but has no result.
    if (!a || !b || !view.result) return [];
    return [
      {
        first: a.team,
        second: b.team,
        overs: view.overs,
        outcome: 'completed',
        totals: [a, b],
        superOverWinner: view.result.winner,
      },
    ];
  });
}

/** Everybody a scorecard mentions for one team, fielders too. */
export const namesOf = ({ innings }: MatchView, team: string): string[] =>
  innings.flatMap(({ team: batting, card }) => {
    if (!card) return [];
    if (batting === team) return card.batting.map(({ name }) => name);
    const helped = card.batting.flatMap(({ bowler, fielder }) => [bowler ?? [], fielder ?? []]);
    return [...card.bowling.map(({ name }) => name), ...helped.flat()];
  });

/** Most runs and most wickets, up to three of each. Leaves out figures that are not known. */
export function topPlayers({ card }: Pick<InningsView, 'card'>) {
  const batters = (card?.batting ?? []).flatMap(({ runs, ...entry }) =>
    runs === null ? [] : [{ ...entry, runs }],
  );
  const bowlers = (card?.bowling ?? []).flatMap(({ wickets, ...entry }) =>
    wickets ? [{ ...entry, wickets }] : [],
  );
  // An unknown number only decides between players who are level, and then comes last.
  const last = (value: number | null) => value ?? Number.MAX_SAFE_INTEGER;
  return {
    batters: batters
      .toSorted((a, b) => b.runs - a.runs || last(a.balls) - last(b.balls))
      .slice(0, 3),
    bowlers: bowlers
      .toSorted((a, b) => b.wickets - a.wickets || last(a.runs) - last(b.runs))
      .slice(0, 3),
  };
}
