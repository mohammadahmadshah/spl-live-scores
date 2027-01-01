import { expect, test } from 'vitest';
import { type MatchRecord, matchView } from '../shared/match';
import { filterQuery, matchesToScore, readFilters, sortMatches } from './matchList';

const match = (id: string, more: Partial<MatchRecord> = {}) =>
  matchView({
    id,
    group: 'A',
    teams: ['Reds', 'Blues'],
    overs: 20,
    innings: [],
    streams: {},
    ...more,
  });
const ids = (matches: { id: string }[]) => matches.map(({ id }) => id);
const all = { group: '', team: '' };

const matches = [
  match('1', { noResult: true }),
  match('2', { innings: [{ team: 'Reds', events: [{ type: 'ball', runs: 1 }] }] }),
  match('3'),
  match('4', { group: 'B', teams: ['Golds', 'Greens'], startsAt: '2027-01-02T18:00:00Z' }),
  match('5', { startsAt: '2027-01-01T18:00:00Z' }),
  match('6', { noResult: true }),
];

test('live, upcoming by time, and the newest results first', () => {
  const { live, upcoming, finished } = sortMatches(matches, all);
  expect(ids(live)).toEqual(['2']);
  expect(ids(upcoming)).toEqual(['5', '4', '3']);
  expect(ids(finished)).toEqual(['6', '1']);
});

test('the result with the newest score is first, whatever its place in the fixtures', () => {
  const { finished } = sortMatches(
    [
      match('1', { noResult: true, updatedAt: '2027-01-02T18:00:00Z' }),
      match('2', { noResult: true, updatedAt: '2027-01-01T18:00:00Z' }),
      match('3', { noResult: true }),
      match('4', { noResult: true, updatedAt: '2027-01-03T18:00:00Z' }),
    ],
    all,
  );
  expect(ids(finished)).toEqual(['4', '1', '2', '3']);
});

test('a finished match stays in the list to score until an admin has decided it', () => {
  const innings = (second: number): MatchRecord['innings'] => [
    { team: 'Reds', events: [{ type: 'set', runs: 150, wickets: 4, balls: 120 }] },
    { team: 'Blues', events: [{ type: 'set', runs: second, wickets: 6, balls: 120 }] },
  ];
  const { live, upcoming, finished } = matchesToScore([
    ...matches,
    match('7', { innings: innings(140) }),
    match('8', { innings: innings(140), confirmed: true }),
    match('9', { innings: innings(150), superOverWinner: 'Reds' }),
    match('10', { innings: innings(150) }),
  ]);
  expect(ids(live)).toEqual(['2', '10']);
  expect(ids(upcoming)).toEqual(['5', '4', '3']);
  expect(ids(finished)).toEqual(['7']);
});

test('filters by group and team', () => {
  expect(ids(sortMatches(matches, { ...all, group: 'B' }).upcoming)).toEqual(['4']);
  expect(ids(sortMatches(matches, { ...all, team: 'Greens' }).upcoming)).toEqual(['4']);
  expect(ids(sortMatches(matches, { group: 'A', team: 'Greens' }).upcoming)).toEqual([]);
});

test('filters survive in the link', () => {
  const filters = { group: 'C', team: 'West Indies' };
  expect(readFilters(filterQuery(filters))).toEqual(filters);
  expect(filterQuery(all)).toBe('');
});
