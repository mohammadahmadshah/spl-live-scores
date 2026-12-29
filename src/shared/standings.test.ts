import { expect, test } from 'vitest';
import { parseOvers } from './scoring';
import { type FinishedMatch, formatNetRunRate, standings } from './standings';

const total = (runs: number, wickets: number, overs: string) => ({
  runs,
  wickets,
  balls: parseOvers(overs),
});
const played = (
  first: string,
  a: ReturnType<typeof total>,
  second: string,
  b: ReturnType<typeof total>,
): FinishedMatch => ({ first, second, overs: 20, outcome: 'completed', totals: [a, b] });

const TEAMS = ['Reds', 'Blues', 'Greens', 'Golds'];
const row = (matches: FinishedMatch[], team: string) => {
  const found = standings(TEAMS, matches).find((entry) => entry.team === team);
  if (!found) throw new Error(team);
  return found;
};

test('before any match', () => {
  const table = standings(TEAMS, []);
  expect(table.map((entry) => entry.team)).toEqual(['Blues', 'Golds', 'Greens', 'Reds']);
  expect(table[0]).toMatchObject({ played: 0, points: 0, netRunRate: null });
});

test('one chase', () => {
  // 143 in 17.3 overs is 8.1714 an over. 142 in 20 is 7.1. The difference is 1.0714.
  const matches = [played('Reds', total(142, 7, '20'), 'Blues', total(143, 7, '17.3'))];
  expect(row(matches, 'Blues')).toMatchObject({ played: 1, won: 1, points: 2 });
  expect(row(matches, 'Blues').netRunRate).toBeCloseTo(1.0714, 4);
  expect(row(matches, 'Reds')).toMatchObject({ played: 1, lost: 1, points: 0 });
  expect(row(matches, 'Reds').netRunRate).toBeCloseTo(-1.0714, 4);
});

test('a side bowled out counts as facing all 20 overs', () => {
  // 100 all out in 10 overs is 5 an over here, not 10.
  const matches = [played('Reds', total(160, 5, '20'), 'Blues', total(100, 10, '10'))];
  expect(row(matches, 'Reds').netRunRate).toBeCloseTo(3, 6);
});

test('net run rate uses total runs and balls, not the average of each match', () => {
  const matches = [
    played('Reds', total(200, 5, '20'), 'Blues', total(100, 5, '20')),
    played('Greens', total(60, 10, '12'), 'Reds', total(61, 0, '5')),
  ];
  // For: 261 in 25 overs. Against: 160 in 40 overs.
  expect(row(matches, 'Reds').netRunRate).toBeCloseTo(261 / 25 - 160 / 40, 6);
});

test('a super over decides level scores and leaves the net run rate alone', () => {
  const level = played('Reds', total(150, 5, '20'), 'Blues', total(150, 8, '20'));
  expect(() => standings(TEAMS, [level])).toThrow('super over');
  const matches = [{ ...level, superOverWinner: 'second' as const }];
  expect(row(matches, 'Blues')).toMatchObject({ won: 1, points: 2, netRunRate: 0 });
  expect(row(matches, 'Reds')).toMatchObject({ lost: 1, points: 0, netRunRate: 0 });
});

test('a no result shares the points and leaves the rate alone', () => {
  const matches: FinishedMatch[] = [
    { first: 'Reds', second: 'Greens', overs: 20, outcome: 'no-result' },
  ];
  expect(row(matches, 'Reds')).toMatchObject({ played: 1, noResult: 1, points: 1 });
  expect(row(matches, 'Greens').netRunRate).toBeNull();
});

test('level on points, the better net run rate goes first', () => {
  const matches = [
    played('Reds', total(151, 5, '20'), 'Greens', total(150, 5, '20')),
    played('Blues', total(200, 5, '20'), 'Golds', total(100, 5, '20')),
  ];
  expect(standings(TEAMS, matches).map((entry) => entry.team)).toEqual([
    'Blues',
    'Reds',
    'Greens',
    'Golds',
  ]);
});

test('a team from another group is an error, not a silent extra row', () => {
  const stray = played('Reds', total(1, 0, '1'), 'Purples', total(2, 0, '1'));
  expect(() => standings(TEAMS, [stray])).toThrow('Purples');
});

test('shows net run rate with a sign and three decimals', () => {
  expect(formatNetRunRate(1.0714)).toBe('+1.071');
  expect(formatNetRunRate(-0.25)).toBe('-0.250');
  expect(formatNetRunRate(-0.0001)).toBe('0.000');
  expect(formatNetRunRate(null)).toBe('-');
});
