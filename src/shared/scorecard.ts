import { playerKey } from './players';
import {
  applyEvent,
  BALLS_PER_OVER,
  type BallEvent,
  type BatterFigures,
  type BattingEntry,
  type BowlingEntry,
  ballRuns,
  emptyInnings,
  type InningsEvent,
  type InningsRules,
  type InningsState,
  isLegal,
  overFits,
  type SetEvent,
} from './scoring';

export type Scorecard = {
  batting: BattingEntry[];
  bowling: BowlingEntry[];
  /** Total minus the batters' runs. Null while the card is incomplete. */
  extras: number | null;
  /** Every batter and every ball is accounted for. */
  complete: boolean;
  /** Somebody typed this card in, and may have said that players are missing. */
  typedIn: boolean;
};

const newBatter = (name: string): BattingEntry => ({
  name,
  runs: 0,
  balls: 0,
  fours: 0,
  sixes: 0,
  out: false,
});

const forgetBoundaries = (entry: BattingEntry) => {
  entry.fours = null;
  entry.sixes = null;
};

const add = (value: number | null, more: number) => (value === null ? null : value + more);

/** Works out the batting and bowling cards from whatever the events say about the players. */
export function scorecard(events: readonly InningsEvent[], rules: InningsRules): Scorecard {
  let state = emptyInnings();
  let batting = new Map<string, BattingEntry>();
  let bowling = new Map<string, BowlingEntry>();
  /** The last time both batters could be read, and the score then. */
  let crease = null as { keys: string[]; at: InningsState } | null;
  let lastBowler: { key: string; at: InningsState } | null = null;
  let unnamed = false;
  /** What the person who typed in a card said, until something more is scored. */
  let said: boolean | null = null;
  let typedIn = false;

  const batter = (name: string) => {
    const key = playerKey(name);
    const entry = batting.get(key) ?? newBatter(name);
    batting.set(key, entry);
    return entry;
  };
  const bowler = (name: string) => {
    const key = playerKey(name);
    const entry = bowling.get(key) ?? { name, balls: 0, runs: 0, wickets: 0 };
    bowling.set(key, entry);
    return entry;
  };

  function onBall(event: BallEvent) {
    if (!event.batter || !event.bowler) unnamed = true;
    const bye = event.extra === 'bye' || event.extra === 'leg-bye';
    const offBat = !event.extra || (event.extra === 'no-ball' && event.offBat !== false);
    if (event.batter) {
      const entry = batter(event.batter);
      if (event.extra !== 'wide') entry.balls = add(entry.balls, 1);
      if (offBat) {
        entry.runs = add(entry.runs, event.runs);
        if (event.runs === 4) entry.fours = add(entry.fours, 1);
        if (event.runs === 6) entry.sixes = add(entry.sixes, 1);
        // The game counted a boundary wrong, and does not say which one.
        if (event.runs > 6) forgetBoundaries(entry);
      }
    }
    if (event.bowler) {
      const entry = bowler(event.bowler);
      if (isLegal(event)) entry.balls = add(entry.balls, 1);
      if (!bye) {
        entry.runs = add(entry.runs, event.extra === 'no-ball' && !offBat ? 1 : ballRuns(event));
      }
      if (event.wicket && event.howOut !== 'run out') entry.wickets = add(entry.wickets, 1);
    }
    const out = event.wicket && (event.out ?? (event.partnerOut ? undefined : event.batter));
    if (out) {
      const { howOut, fielder } = event;
      const credited = howOut && howOut !== 'run out' ? event.bowler : undefined;
      Object.assign(batter(out), { out: true, howOut, bowler: credited, fielder });
    }
  }

  function onReading(event: SetEvent) {
    if (event.batters) {
      if (crease) someoneOut(crease, event, event.batters);
      crease = { keys: event.batters.map(({ name }) => playerKey(name)), at: state };
      for (const { name, runs, balls } of event.batters) {
        const entry = batter(name);
        // Without the figures before this, nobody knows what was scored since.
        const scored = entry.runs === null ? -1 : runs - entry.runs;
        const faced = entry.balls === null ? -1 : balls - entry.balls;
        // A boundary is only certain when a single ball separates two readings.
        const oneBall = faced >= 0 && faced <= 1;
        if (scored < 0 || faced < 0 || (!oneBall && scored >= 4)) {
          forgetBoundaries(entry);
        } else if (oneBall && scored === 4) entry.fours = add(entry.fours, 1);
        else if (oneBall && scored === 6) entry.sixes = add(entry.sixes, 1);
        Object.assign(entry, { runs, balls, out: false });
      }
    }
    if (!event.bowler) return;
    const key = playerKey(event.bowler.name);
    if (lastBowler && lastBowler.key !== key) finishOver(lastBowler, event);
    Object.assign(bowler(event.bowler.name), event.bowler, {
      name: bowler(event.bowler.name).name,
    });
    lastBowler = { key, at: state };
  }

  /**
   * A batter who is gone after a wicket is out. The bar shows the next batter before it counts the
   * ball that got the last one out, so that ball is added here.
   */
  function someoneOut(
    { keys, at }: { keys: string[]; at: InningsState },
    now: SetEvent,
    batters: BatterFigures[],
  ) {
    const left = keys.filter((key) => !batters.some(({ name }) => playerKey(name) === key));
    const [only] = left;
    const gone = only && batting.get(only);
    if (!gone || now.wickets <= at.wickets) return;
    const entries = left.flatMap((key) => batting.get(key) ?? []);
    for (const entry of entries) entry.out = true;
    // What the others did since then is known, so the rest was his.
    const rest = { runs: now.runs - at.runs, balls: now.balls - at.balls };
    for (const { name, runs, balls } of batters) {
      const before = batting.get(playerKey(name));
      rest.runs -= runs - (before?.runs ?? 0);
      rest.balls -= balls - (before?.balls ?? 0);
    }
    const sure = left.length === 1 && now.wickets === at.wickets + 1;
    if (sure && rest.balls > 0 && (rest.balls === 1 || rest.runs === 0))
      gone.balls = add(gone.balls, rest.balls);
    else if (!sure || rest.balls !== 0) entries.forEach(forgetBoundaries);
  }

  /** The bar moves on before showing the last ball, so the bowler's figures stop one ball short. */
  function finishOver({ key, at }: { key: string; at: InningsState }, event: SetEvent) {
    const entry = bowling.get(key);
    if (!entry || entry.balls === null || entry.balls % BALLS_PER_OVER !== BALLS_PER_OVER - 1)
      return;
    const over = event.over && overFits(event.over, event) ? event.over : [];
    if (event.balls - over.filter(isLegal).length !== at.balls + 1) return;
    entry.balls++;
    const before = over.reduce((sum, ball) => sum + ballRuns(ball), 0);
    const wicketsBefore = over.filter((ball) => ball.wicket).length;
    entry.runs = add(entry.runs, event.runs - before - at.runs);
    entry.wickets = add(entry.wickets, event.wickets - wicketsBefore - at.wickets);
  }

  for (const event of events) {
    const before = state;
    state = applyEvent(state, event, rules);
    if (event.type === 'card') {
      crease = null;
      batting = new Map(event.batting.map((entry) => [playerKey(entry.name), { ...entry }]));
      bowling = new Map(event.bowling.map((entry) => [playerKey(entry.name), { ...entry }]));
      said = event.complete;
      typedIn = true;
      continue;
    }
    if (event.type !== 'end') said = null;
    if (event.type === 'ball') {
      onBall(event);
      // A ball with its batter named keeps the card up to date.
      if (crease?.at === before && event.batter) crease = { keys: crease.keys, at: state };
    }
    if (event.type === 'set') onReading(event);
  }

  // What the last batters did after they were last seen is not known.
  const movedOn = (at: InningsState) =>
    state.end === 'not-seen' || at.balls !== state.balls || at.runs !== state.runs;
  if (crease && movedOn(crease.at)) {
    for (const key of crease.keys) {
      const entry = batting.get(key);
      if (entry && !entry.out) forgetBoundaries(entry);
    }
  }

  const cards = { batting: [...batting.values()], bowling: [...bowling.values()] };
  const sum = (list: (number | null)[]) =>
    list.reduce<number>((total, value) => total + (value ?? 0), 0);
  const gaps = [...cards.batting, ...cards.bowling].some(
    (entry) =>
      entry.runs === null || entry.balls === null || ('wickets' in entry && entry.wickets === null),
  );
  const batted = sum(cards.batting.map((entry) => entry.runs));
  const complete =
    said ??
    (state.end !== null &&
      state.end !== 'not-seen' &&
      !unnamed &&
      // A batter who never faced a ball may not have been named.
      cards.batting.length <= Math.min(state.wickets + 2, 11) &&
      cards.batting.filter((entry) => entry.out).length === state.wickets &&
      !gaps &&
      sum(cards.bowling.map((entry) => entry.balls)) === state.balls &&
      batted <= state.runs);
  const extras = complete ? state.runs - batted : null;
  return { ...cards, complete, typedIn, extras };
}
