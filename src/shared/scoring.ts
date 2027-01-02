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
  /** Player names. All optional, because a scorer may only tap runs. */
  batter?: string;
  bowler?: string;
  /** Who was out, when it was not the batter facing. */
  out?: string;
  /** The batter at the other end was out. `out` says who, if that is known. */
  partnerOut?: boolean;
  howOut?: string;
  /** Who took the catch, made the stumping or ran the batter out. */
  fielder?: string;
};

/** A batter's figures as shown on the score bar. */
export type BatterFigures = { name: string; runs: number; balls: number };
/** A bowler's figures as shown on the score bar. `balls` counts legal deliveries. */
export type BowlerFigures = { name: string; balls: number; runs: number; wickets: number };

/**
 * The score at one moment: a reading of the score bar, a late start, a correction, or scoring over
 * by over. Whatever the source could not see is left out.
 */
export type SetEvent = {
  type: 'set';
  runs: number;
  wickets: number;
  balls: number;
  /** Deliveries so far in the current over. Ignored if they do not fit the score. */
  over?: BallEvent[];
  /** The batters at the crease. */
  batters?: BatterFigures[];
  bowler?: BowlerFigures;
  /** Fixes an earlier mistake, so the difference in runs was not scored in this over. */
  correction?: boolean;
};

/** The innings is over, though the last ball was not seen. */
export type EndEvent = {
  type: 'end';
  /** Nobody said so: play had simply moved on when the score was next seen. */
  assumed?: true;
};

/** A line on a scorecard. Null where a typed in card was left empty: nobody knows. */
export type BattingEntry = {
  name: string;
  runs: number | null;
  balls: number | null;
  /** Null when not every ball was seen. */
  fours: number | null;
  sixes: number | null;
  out: boolean;
  howOut?: string;
  /** Who got the batter out. Left out when not known, and for a run out there is no bowler. */
  bowler?: string;
  fielder?: string;
};
export type BowlingEntry = {
  name: string;
  balls: number | null;
  runs: number | null;
  wickets: number | null;
};

/** A scorecard typed in by hand. Replaces whatever was worked out so far. */
export type CardEvent = {
  type: 'card';
  batting: BattingEntry[];
  bowling: BowlingEntry[];
  complete: boolean;
};

export type InningsEvent = BallEvent | SetEvent | EndEvent | CardEvent;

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
  /** Deliveries in the current over, or the last one if it has just ended. Empty when not known. */
  thisOver: BallEvent[];
  /** The next ball is a free hit. */
  freeHit: boolean;
  /** `not-seen`: it is over, but the last score seen is not the final one. */
  end: 'all-out' | 'overs-complete' | 'target-reached' | 'not-seen' | null;
};

export class ScoringError extends Error {}

/** Runs a delivery adds to the total, with any penalty. */
export const ballRuns = (ball: BallEvent) => ball.runs + (isLegal(ball) ? 0 : 1);

/** Whether the deliveries can be the current over at this score. */
export function overFits(over: readonly BallEvent[], { runs, wickets, balls }: Total): boolean {
  const legal = over.filter(isLegal).length;
  const partial = balls % BALLS_PER_OVER;
  return (
    (legal === partial || (partial === 0 && legal === BALLS_PER_OVER && balls > 0)) &&
    over.reduce((sum, ball) => sum + ballRuns(ball), 0) <= runs &&
    over.filter((ball) => ball.wicket).length <= wickets
  );
}

const isCount = (value: number) => Number.isInteger(value) && value >= 0;

/** The ways a batter can be out that a scorer can choose. */
export const DISMISSALS = ['bowled', 'caught', 'lbw', 'run out', 'stumped', 'hit wicket'] as const;
export type Dismissal = (typeof DISMISSALS)[number];

/** Whether the next ball is a free hit. It follows a no-ball, and a wide does not use it up. */
const freeHitAfter = ({ extra }: BallEvent, before: boolean) =>
  extra === 'no-ball' || (extra === 'wide' && before);

/** How a batter can be out on this ball. */
export function possibleDismissals(
  extra: Extra | undefined,
  freeHit: boolean,
): readonly Dismissal[] {
  if (freeHit || extra === 'no-ball') return ['run out'];
  if (extra === 'wide') return ['run out', 'stumped', 'hit wicket'];
  if (extra) return ['run out'];
  return DISMISSALS;
}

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
  freeHit: false,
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
    const thisOver = event.over && overFits(event.over, event) ? event.over : [];
    // A free hit is still to come as long as no other ball has counted.
    const waiting = balls === state.balls && state.freeHit;
    return {
      runs,
      wickets,
      balls,
      extras: Math.min(state.extras, runs),
      thisOver,
      freeHit: thisOver.reduce((free, ball) => freeHitAfter(ball, free), waiting),
      end: endOf({ runs, wickets, balls }, rules),
    };
  }

  if (event.type === 'card') return state;

  if (event.type === 'end') {
    if (state.end) return state;
    // A side only stops short of its overs by being bowled out. The last ball is often not shown.
    const allBalls = rules.overs * BALLS_PER_OVER;
    if (state.balls >= allBalls - 1) return { ...state, balls: allBalls, end: 'overs-complete' };
    if (event.assumed && state.wickets < MAX_WICKETS - 1) return { ...state, end: 'not-seen' };
    return { ...state, wickets: MAX_WICKETS, end: 'all-out' };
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
    freeHit: freeHitAfter(event, state.freeHit),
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
