/** Made-up matches for building and testing the site. No fixture or score here is real. */
import type { MatchRecord } from '../shared/match';
import { BALLS_PER_OVER, type InningsEvent, parseOvers } from '../shared/scoring';
import type { MatchStore, Team } from './store';

const GROUPS: Record<string, [string, string, string, string]> = {
  A: ['Australia', 'Ireland', 'Namibia', 'Sri Lanka'],
  B: ['Bangladesh', 'India', 'Netherlands', 'Zimbabwe'],
  C: ['Afghanistan', 'New Zealand', 'USA', 'West Indies'],
  D: ['England', 'Pakistan', 'Scotland', 'South Africa'],
};

const teams: Team[] = Object.entries(GROUPS).flatMap(([group, names]) =>
  names.map((name) => ({ name, group })),
);

/** Six balls that add up to `runs`, with the wicket on the last ball that has no runs. */
function over(runs: number, wicket: boolean): InningsEvent[] {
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

type Sample = Partial<Omit<MatchRecord, 'updatedAt'>> & { secondsAgo?: number };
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
        events: innings(
          [8, 5, 11, 7, 9, 4, 6, 12, 8, 10, 3, 9, 7, 11, 6, 14, 8, 12, 9, 5],
          [2, 6, 7, 11, 15, 20],
        ),
      },
      {
        team: 'USA',
        events: [
          ...innings([6, 9, 12, 4, 11, 8, 7, 15, 5, 9, 10, 6, 11], [4, 7, 9]),
          { type: 'ball', runs: 1 },
          { type: 'ball', runs: 4 },
          { type: 'ball', runs: 0, wicket: true },
          { type: 'ball', runs: 0 },
        ],
      },
    ],
    streams: { USA: STREAM, 'West Indies': STREAM },
    secondsAgo: 12,
  },
  'India v Netherlands': {
    innings: [{ team: 'India', events: innings([7, 11, 9, 4, 13], [4]) }],
    streams: { India: STREAM },
    secondsAgo: 540,
  },
  'Pakistan v Scotland': {
    innings: [{ team: 'Scotland', events: total(151, 8, '20') }],
    streams: { Pakistan: STREAM },
    secondsAgo: 95,
  },
  'Australia v Ireland': result(
    'Australia',
    total(188, 5, '20'),
    'Ireland',
    total(141, 10, '17.2'),
  ),
  'Namibia v Sri Lanka': result('Namibia', total(129, 9, '20'), 'Sri Lanka', total(132, 4, '16.1')),
  'Afghanistan v New Zealand': {
    ...result('New Zealand', total(156, 7, '20'), 'Afghanistan', total(156, 8, '20')),
    superOverWinner: 'Afghanistan',
  },
  'Bangladesh v Zimbabwe': { noResult: true, confirmed: true },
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
  ).map((pair) => ({ group, teams: pair })),
);

function records(): MatchRecord[] {
  return fixtures.map(({ group, teams: pair }, i) => {
    const { secondsAgo, ...sample } = SAMPLES[pair.join(' v ')] ?? {};
    return {
      id: String(i + 1),
      group,
      teams: pair,
      overs: 20,
      innings: [],
      streams: {},
      ...sample,
      updatedAt:
        secondsAgo === undefined
          ? undefined
          : new Date(Date.now() - secondsAgo * 1000).toISOString(),
    };
  });
}

export const sampleStore: MatchStore = {
  sample: true,
  teams: async () => teams,
  matches: async () => records(),
  match: async (id) => records().find((record) => record.id === id),
};
