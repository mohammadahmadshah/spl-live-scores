import { describe, expect, test } from 'vitest';
import { type MatchRecord, matchView } from './match';
import { roundFilter, roundName, type Stage, tournament } from './tournament';

const TEAMS = ['Reds', 'Blues', 'Golds', 'Greens', 'Pinks', 'Greys', 'Whites', 'Blacks'];
const teams = TEAMS.map((name, i) => ({ name, group: i < 4 ? 'A' : 'B' }));

/** The first team always wins, by `margin` runs. */
const won = (stage: Stage, group: string, winner: string, loser: string, margin = 10) => {
  const total = (runs: number) => ({ type: 'set' as const, runs, wickets: 5, balls: 120 });
  const record: MatchRecord = {
    id: '1',
    stage,
    group,
    teams: [winner, loser],
    overs: 20,
    innings: [
      { team: winner, events: [total(150)] },
      { team: loser, events: [total(150 - margin)] },
    ],
    streams: {},
    confirmed: true,
  };
  return matchView(record);
};
/** Everyone plays everyone, and the earlier team in the list wins. */
const played = (stage: Stage, group: string, order: string[]) =>
  order.flatMap((winner, i) => order.slice(i + 1).map((loser) => won(stage, group, winner, loser)));

const [one, two] = [TEAMS.slice(0, 4), TEAMS.slice(4)];
const super8 = [...played('super-8', '1', one), ...played('super-8', '2', two)];
const names = (matches: Parameters<typeof tournament>[1]) =>
  tournament(teams, matches).knockouts.map(({ sides }) => sides.map(({ team }) => team));

test('what a round is called', () => {
  expect(roundName({ stage: 'group', group: 'C' })).toBe('Group C');
  expect(roundName({ stage: 'super-8', group: '2' })).toBe('Super 8 Group 2');
  expect(roundName({ stage: 'semi-final', group: '1' })).toBe('Semi-final 1');
  expect(roundName({ stage: 'final', group: '' })).toBe('Final');
  expect(roundFilter({ stage: 'semi-final', group: '1' })).toBe('Knockouts');
});

test('Super 8 results stay out of the group tables, and the other way round', () => {
  const { tables } = tournament(teams, [
    won('group', 'A', 'Reds', 'Blues'),
    won('super-8', '1', 'Pinks', 'Reds'),
  ]);
  expect(tables.map((entry) => roundName(entry))).toEqual([
    'Super 8 Group 1',
    'Group A',
    'Group B',
  ]);
  const points = tables.map(({ standings }) => standings.map((row) => [row.team, row.points]));
  expect(points[0]).toEqual([
    ['Pinks', 2],
    ['Reds', 0],
  ]);
  expect(points[1]?.[0]).toEqual(['Reds', 2]);
});

describe('who is through', () => {
  test('nobody until the group is complete', () => {
    expect(names(super8.slice(0, 5))).toEqual([
      [null, null],
      [null, null],
      [null, null],
    ]);
  });

  test('the semi-finals cross the two groups', () => {
    expect(names(super8)).toEqual([
      ['Reds', 'Greys'],
      ['Pinks', 'Blues'],
      [null, null],
    ]);
  });

  test('teams level on everything leave the place open', () => {
    const circle = [
      ...['Blues', 'Golds', 'Greens'].map((loser) => won('super-8', '1', 'Reds', loser)),
      won('super-8', '1', 'Blues', 'Golds'),
      won('super-8', '1', 'Golds', 'Greens'),
      won('super-8', '1', 'Greens', 'Blues'),
    ];
    expect(names(circle).slice(0, 2)).toEqual([
      ['Reds', null],
      [null, null],
    ]);
  });

  test('the final waits for both semi-finals, not for an admin', () => {
    const first = won('semi-final', '1', 'Greys', 'Reds');
    const second = won('semi-final', '2', 'Pinks', 'Blues');
    const open = { ...second, confirmed: false };
    expect(names([...super8, first, open])[2]).toEqual(['Greys', 'Pinks']);
    expect(names([...super8, first])[2]).toEqual(['Greys', null]);
  });
});

test('a match between two groups is left out instead of taking every table down', () => {
  const { tables } = tournament(teams, [
    won('group', 'A', 'Reds', 'Blues'),
    won('group', 'A', 'Golds', 'Pinks'),
    won('group', 'B', 'Pinks', 'Greys'),
  ]);
  const points = tables.map(({ standings }) => standings.map((row) => row.points));
  expect(points).toEqual([
    [2, 0, 0, 0],
    [2, 0, 0, 0],
  ]);
});
