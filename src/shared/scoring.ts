/** Cricket scoring rules. Pure functions, shared by the site and the API. */

export const BALLS_PER_OVER = 6;
export const MAX_WICKETS = 10;

export type Extra = 'wide' | 'no-ball' | 'bye' | 'leg-bye';

/** One delivery. */
export type BallEvent = {
  type: 'ball';
  /** Runs off the bat, or run as extras when `extra` is set. Excludes the wide or no-ball penalty. */
  runs: number;
  extra?: Extra;
  /** On a no-ball, whether `runs` came off the bat. Defaults to true. */
  offBat?: boolean;
  wicket?: boolean;
};

/** Sets the score directly: a late start, a correction, or scoring over by over. */
export type SetEvent = { type: 'set'; runs: number; wickets: number; balls: number };

export type InningsEvent = BallEvent | SetEvent;

export type InningsRules = {
  overs: number;
  /** Runs needed to win. Only for a chase. */
  target?: number;
};

export type InningsState = {
  runs: number;
  wickets: number;
  /** Legal deliveries bowled. */
  balls: number;
  extras: number;
  /** Deliveries in the current over, or the last one if it has just ended. Empty after a direct change. */
  thisOver: BallEvent[];
  end: 'all-out' | 'overs-complete' | 'target-reached' | null;
};

export class ScoringError extends Error {}

const isCount = (value: number) => Number.isInteger(value) && value >= 0;

export const isLegal = (ball: BallEvent) => ball.extra !== 'wide' && ball.extra !== 'no-ball';

function endOf(
  { runs, wickets, balls }: Pick<InningsState, 'runs' | 'wickets' | 'balls'>,
  rules: InningsRules,
): InningsState['end'] {
  if (rules.target !== undefined && runs >= rules.target) return 'target-reached';
  if (wickets >= MAX_WICKETS) return 'all-out';
  if (balls >= rules.overs * BALLS_PER_OVER) return 'overs-complete';
  return null;
}

export const emptyInnings = (): InningsState => ({
  runs: 0,
  wickets: 0,
  balls: 0,
  extras: 0,
  thisOver: [],
  end: null,
});

export function applyEvent(
  state: InningsState,
  event: InningsEvent,
  rules: InningsRules,
): InningsState {
  if (event.type === 'set') {
    const { runs, wickets, balls } = event;
    if (!isCount(runs)) throw new ScoringError('Runs must be a whole number, 0 or more.');
    if (!isCount(wickets) || wickets > MAX_WICKETS) {
      throw new ScoringError(`Wickets must be between 0 and ${MAX_WICKETS}.`);
    }
    if (!isCount(balls) || balls > rules.overs * BALLS_PER_OVER) {
      throw new ScoringError(`Overs must be between 0 and ${rules.overs}.`);
    }
    // Always allowed, even after the innings has ended, so a mistake can be fixed.
    return {
      runs,
      wickets,
      balls,
      extras: Math.min(state.extras, runs),
      thisOver: [],
      end: endOf({ runs, wickets, balls }, rules),
    };
  }

  if (state.end) throw new ScoringError('This innings has ended.');
  if (!isCount(event.runs)) throw new ScoringError('Runs must be a whole number, 0 or more.');

  const penalty = isLegal(event) ? 0 : 1;
  const runsAreExtras =
    event.extra === 'wide' ||
    event.extra === 'bye' ||
    event.extra === 'leg-bye' ||
    (event.extra === 'no-ball' && event.offBat === false);
  const overHasEnded = state.balls % BALLS_PER_OVER === 0 && state.thisOver.some(isLegal);

  const next = {
    runs: state.runs + event.runs + penalty,
    wickets: state.wickets + (event.wicket ? 1 : 0),
    balls: state.balls + (isLegal(event) ? 1 : 0),
  };
  return {
    ...next,
    extras: state.extras + penalty + (runsAreExtras ? event.runs : 0),
    thisOver: overHasEnded ? [event] : [...state.thisOver, event],
    end: endOf(next, rules),
  };
}

/** Replays an innings. Undo means dropping the last event and replaying the rest. */
export const scoreInnings = (events: readonly InningsEvent[], rules: InningsRules) =>
  events.reduce((state, event) => applyEvent(state, event, rules), emptyInnings());

/** 68 balls is "11.2". */
export const formatOvers = (balls: number) =>
  `${Math.floor(balls / BALLS_PER_OVER)}.${balls % BALLS_PER_OVER}`;

/** "11.2" is 68 balls. */
export function parseOvers(text: string): number {
  const match = /^(\d+)(?:\.([0-5]))?$/.exec(text.trim());
  if (!match) throw new ScoringError('Write overs like 11.2, with 0 to 5 after the point.');
  return Number(match[1]) * BALLS_PER_OVER + Number(match[2] ?? 0);
}

/** Runs per over, or null before the first ball. */
export const runRate = (runs: number, balls: number) =>
  balls === 0 ? null : (runs * BALLS_PER_OVER) / balls;

/** What the chasing side still needs, or null when it is over or not a chase. */
export function chase(state: InningsState, rules: InningsRules) {
  if (rules.target === undefined || state.end) return null;
  const runs = rules.target - state.runs;
  const balls = rules.overs * BALLS_PER_OVER - state.balls;
  return { runs, balls, requiredRate: (runs * BALLS_PER_OVER) / balls };
}

export type Total = Pick<InningsState, 'runs' | 'wickets' | 'balls'>;

export type Result =
  | { winner: 'first'; byRuns: number }
  | { winner: 'second'; byWickets: number; ballsLeft: number }
  | { winner: Side; bySuperOver: true };

/** The side that batted first, or the side that chased. */
export type Side = 'first' | 'second';

/**
 * The result of a match in which both innings have ended.
 * Null when the scores are level and the super over has not been decided.
 */
export function matchResult(
  first: Total,
  second: Total,
  overs: number,
  superOverWinner?: Side,
): Result | null {
  if (second.runs > first.runs) {
    return {
      winner: 'second',
      byWickets: MAX_WICKETS - second.wickets,
      ballsLeft: overs * BALLS_PER_OVER - second.balls,
    };
  }
  if (second.runs === first.runs) {
    return superOverWinner ? { winner: superOverWinner, bySuperOver: true } : null;
  }
  return { winner: 'first', byRuns: first.runs - second.runs };
}
