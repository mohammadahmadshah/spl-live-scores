/** Made-up matches for building and testing the site. No fixture or score here is real. */
import type { Change, TeamSide } from '../shared/history';
import { BALLS_PER_OVER, type BallEvent, type InningsEvent, parseOvers } from '../shared/scoring';
import type { Database } from './db';
import { createStore } from './store';
import { type Tap, WHOLE_MATCH } from './wholeMatch';

const GROUPS: Record<string, [string, string, string, string]> = {
  A: ['Australia', 'Ireland', 'Namibia', 'Sri Lanka'],
  B: ['Bangladesh', 'India', 'Netherlands', 'Zimbabwe'],
  C: ['Afghanistan', 'New Zealand', 'USA', 'West Indies'],
  D: ['England', 'Pakistan', 'Scotland', 'South Africa'],
};

const FIRST = [
  'Adam',
  'Bilal',
  'Chris',
  'Dev',
  'Eli',
  'Faraz',
  'Gus',
  'Hari',
  'Imran',
  'Jay',
  'Kit',
];
const LAST = [
  'Cover',
  'Point',
  'Slip',
  'Gully',
  'Midwicket',
  'Longon',
  'Keeper',
  'Yorker',
  'Googly',
  'Bouncer',
  'Doosra',
];
/** Invented players, named after fielding positions and deliveries so nobody mistakes them. */
const squadOf = (team: number) =>
  FIRST.map((first, i) => `${first} ${LAST[(i + team) % LAST.length]}`);

/** Six balls that add up to `runs`, with the wicket on the last ball that has no runs. */
function over(runs: number, wicket: boolean): BallEvent[] {
  let left = runs;
  const scores = Array.from({ length: BALLS_PER_OVER }, (_, i) => {
    const ballsLeft = BALLS_PER_OVER - i;
    const score = left > 4 * ballsLeft - 4 ? Math.min(6, left) : i % 2 && left >= 4 ? 4 : 1;
    const taken = Math.min(score, left);
    left -= taken;
    return taken;
  });
  const wicketBall = wicket ? scores.lastIndexOf(0) : -1;
  return scores.map((score, i) => ({ type: 'ball', runs: score, wicket: i === wicketBall }));
}

const innings = (runs: number[], wicketOvers: number[]) =>
  runs.flatMap((total, i) => over(total, wicketOvers.includes(i + 1)));

const total = (runs: number, wickets: number, overs: string): InningsEvent[] => [
  { type: 'set', runs, wickets, balls: parseOvers(overs) },
];

/** Puts names to the balls: batters in order, five bowlers taking turns. */
function named(balls: BallEvent[], batting: string[], bowling: string[]): BallEvent[] {
  let [striker = '', partner = ''] = batting;
  let next = 2;
  return balls.map((ball, i) => {
    const bowler = bowling[6 + (Math.floor(i / BALLS_PER_OVER) % 5)];
    const how = { howOut: 'caught', fielder: bowling[i % bowling.length] };
    const event = { ...ball, batter: striker, bowler, ...(ball.wicket && how) };
    if (ball.wicket) striker = batting[next++] ?? '';
    const overEnds = (i + 1) % BALLS_PER_OVER === 0;
    if ((ball.runs % 2 === 1) !== overEnds) [striker, partner] = [partner, striker];
    return event;
  });
}

type Sample = {
  /** In batting order. */
  innings?: { team: string; balls?: BallEvent[]; events?: InningsEvent[]; taps?: Tap[] }[];
  streams?: Record<string, string>;
  enteredAfter?: boolean;
  confirmed?: boolean;
  noResult?: boolean;
  superOverWinner?: string;
};
const result = (a: string, first: InningsEvent[], b: string, second: InningsEvent[]): Sample => ({
  innings: [
    { team: a, events: first },
    { team: b, events: second },
  ],
  confirmed: true,
  enteredAfter: true,
});

const STREAM = 'https://www.youtube.com/';

/** Keyed by the two teams in alphabetical order. Every other fixture has not started. */
const SAMPLES: Record<string, Sample> = {
  'USA v West Indies': {
    innings: [
      {
        team: 'West Indies',
        balls: innings(
          [8, 5, 11, 7, 9, 4, 6, 12, 8, 10, 3, 9, 7, 11, 6, 14, 8, 12, 9, 5],
          [2, 6, 7, 11, 15, 20],
        ),
      },
      {
        team: 'USA',
        balls: [
          ...innings([6, 9, 12, 4, 11, 8, 7, 15, 5, 9, 10, 6, 11], [4, 7, 9]),
          { type: 'ball', runs: 1 },
          { type: 'ball', runs: 4 },
          { type: 'ball', runs: 0, wicket: true },
          { type: 'ball', runs: 0 },
        ],
      },
    ],
    streams: { USA: STREAM, 'West Indies': STREAM },
  },
  'India v Netherlands': {
    innings: [{ team: 'India', balls: innings([7, 11, 9, 4, 13], [4]) }],
    streams: { India: STREAM },
  },
  'Pakistan v Scotland': {
    innings: [{ team: 'Scotland', events: total(151, 8, '20') }],
    streams: { Pakistan: STREAM },
  },
  'Australia v Ireland': {
    innings: [
      {
        team: 'Australia',
        balls: innings(
          [9, 7, 12, 8, 6, 11, 10, 5, 9, 13, 8, 7, 12, 10, 6, 14, 9, 11, 10, 11],
          [2, 5, 8, 12, 15],
        ),
      },
      {
        team: 'Ireland',
        balls: [
          ...innings(
            [8, 6, 10, 7, 9, 5, 12, 6, 8, 11, 7, 9, 6, 10, 8, 7, 10],
            [2, 4, 6, 8, 11, 13, 14, 16, 17],
          ),
          { type: 'ball', runs: 2 },
          { type: 'ball', runs: 0, wicket: true },
        ],
      },
    ],
    confirmed: true,
  },
  'Namibia v Sri Lanka': {
    innings: [
      {
        team: 'Namibia',
        balls: innings(
          [6, 5, 8, 7, 4, 9, 6, 7, 5, 8, 6, 7, 5, 8, 6, 9, 7, 5, 6, 5],
          [2, 4, 5, 9, 11, 13, 15, 18, 19],
        ),
      },
      {
        team: 'Sri Lanka',
        balls: [
          ...innings([9, 7, 8, 10, 6, 8, 9, 7, 8, 6, 9, 8, 7, 10, 8, 8], [2, 5, 8, 13]),
          { type: 'ball', runs: 4 },
        ],
      },
    ],
    confirmed: true,
  },
  'Afghanistan v New Zealand': {
    ...result('New Zealand', total(156, 7, '20'), 'Afghanistan', total(156, 8, '20')),
    superOverWinner: 'Afghanistan',
  },
  'Bangladesh v Zimbabwe': { noResult: true, confirmed: true },
  // Nobody named a player in the next two, as often happens. No admin has checked the first.
  'England v Scotland': {
    innings: [
      { team: 'Scotland', taps: WHOLE_MATCH[0] },
      { team: 'England', taps: WHOLE_MATCH[1] },
    ],
  },
  'Afghanistan v USA': {
    innings: [
      {
        team: 'USA',
        taps: [
          ...innings([7, 12, 4], [2]),
          { type: 'ball', runs: 1 },
          { type: 'ball', runs: 0, extra: 'wide' },
          { type: 'ball', runs: 4, extra: 'no-ball' },
        ],
      },
    ],
  },
  'Bangladesh v India': result('India', total(171, 6, '20'), 'Bangladesh', total(149, 10, '18.3')),
};

/** Everyone in a group plays everyone else once: 24 matches. */
const fixtures = Object.entries(GROUPS).flatMap(([group, [a, b, c, d]]) =>
  (
    [
      [a, b],
      [c, d],
      [a, c],
      [b, d],
      [a, d],
      [b, c],
    ] as [string, string][]
  ).map((teams) => ({ group, teams })),
);

/** Fills an empty database with the sample matches and marks it as sample data. */
export async function seedSample(db: Database) {
  const store = createStore(db);
  const author = { sourceId: null, name: 'Sample data' };
  await db.prepare("INSERT INTO settings (key, value) VALUES ('sample', '1')").run();
  for (const [group, names] of Object.entries(GROUPS)) {
    for (const [i, name] of names.entries()) {
      await store.saveTeam(null, { name, group, squad: squadOf(i) });
    }
  }
  const teams = new Map((await store.teams()).map((team) => [team.name, team]));

  for (const { group, teams: pair } of fixtures) {
    const [a, b] = pair.map((name) => teams.get(name));
    if (!a || !b) throw new Error('Unknown sample team');
    const sample = SAMPLES[pair.join(' v ')] ?? {};
    const { id } = await store.saveFixture(null, {
      stage: 'group',
      group,
      teamA: a.id,
      teamB: b.id,
      overs: 20,
      startsAt: null,
      streamA: sample.streams?.[a.name] ?? null,
      streamB: sample.streams?.[b.name] ?? null,
    });
    const side = (name: string): TeamSide => (name === a.name ? 'a' : 'b');
    const innings = (sample.innings ?? []).map(({ team, balls, events, taps }) => ({
      team: side(team),
      taps,
      events:
        events ??
        named(balls ?? [], (team === a.name ? a : b).squad, (team === a.name ? b : a).squad),
    }));
    const changes: Change[] = sample.enteredAfter
      ? [{ type: 'result', innings: innings.map(({ team, events }) => ({ team, events })) }]
      : innings.flatMap(({ team, events, taps }, i) =>
          (taps ?? events).map((event): Change => {
            if (event.type === 'undo') return event;
            return { type: 'event', innings: i === 0 ? 1 : 2, team, event };
          }),
        );
    if (sample.superOverWinner) {
      changes.push({ type: 'super-over', winner: side(sample.superOverWinner) });
    }
    if (sample.noResult) changes.push({ type: 'no-result', value: true });
    if (sample.confirmed) changes.push({ type: 'confirm', value: true });
    if (changes.length) await store.change(Number(id), author, () => changes);
  }
}
