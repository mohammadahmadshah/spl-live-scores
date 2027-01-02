import { expect, test } from 'vitest';
import { matchView } from './match';
import type { BattingEntry, BowlingEntry, InningsEvent } from './scoring';
import { playerPage, playerStats, sortBy } from './stats';

const bat = (name: string, runs: number, balls: number, out = true): BattingEntry => ({
  name,
  runs,
  balls,
  fours: 1,
  sixes: null,
  out,
});
const bowl = (name: string, balls: number | null, runs: number, wickets: number): BowlingEntry => ({
  name,
  balls,
  runs,
  wickets,
});
type Card = { batting?: BattingEntry[]; bowling?: BowlingEntry[]; complete?: boolean };
const total = (runs: number, wickets: number, card?: Card): InningsEvent[] => [
  { type: 'set', runs, wickets, balls: 120 },
  ...(card ? [{ type: 'card' as const, batting: [], bowling: [], complete: true, ...card }] : []),
];
const match = (first: InningsEvent[], second: InningsEvent[], confirmed = true) =>
  matchView({
    id: '1',
    group: 'A',
    teams: ['Reds', 'Blues'],
    overs: 20,
    streams: {},
    confirmed,
    innings: [
      { team: 'Reds', events: first },
      { team: 'Blues', events: second },
    ],
  });

test('adds up two matches, however the names were written', () => {
  const stats = playerStats([
    match(
      total(180, 1, { batting: [bat('Rohit Sharma', 104, 50), bat('B', 60, 40, false)] }),
      total(90, 5, {}),
    ),
    match(total(120, 1, { batting: [bat('R. SHARMA', 46, 30, false)] }), total(90, 5, {})),
  ]);
  expect(stats.batting.find((row) => row.player === 'Rohit Sharma')).toEqual({
    player: 'Rohit Sharma',
    team: 'Reds',
    matches: 2,
    innings: 2,
    notOuts: 1,
    runs: 150,
    balls: 80,
    highest: 104,
    highestNotOut: false,
    average: 150,
    strikeRate: 187.5,
    fifties: 0,
    hundreds: 1,
    fours: 2,
    sixes: null,
  });
  expect(stats.batting.find((row) => row.player === 'B')).toMatchObject({
    average: null,
    fifties: 1,
    highestNotOut: true,
  });
  expect(stats).toMatchObject({ matches: 2, withCards: 2, complete: 2 });
});

test('bowlers belong to the side in the field', () => {
  const stats = playerStats([
    match(total(120, 6, { bowling: [bowl('Z', 24, 20, 5)] }), total(90, 5)),
    match(total(120, 6, { bowling: [bowl('Z', 23, 27, 0)] }), total(90, 5)),
  ]);
  expect(stats.bowling).toEqual([
    {
      player: 'Z',
      team: 'Blues',
      matches: 2,
      balls: 47,
      runs: 47,
      wickets: 5,
      average: 9.4,
      economy: 6,
      best: { wickets: 5, runs: 20 },
      fiveWickets: 1,
    },
  ]);
});

test('a match without overs counts its wickets and runs, and leaves the economy out', () => {
  const unknown = match(total(120, 6, { bowling: [bowl('Z', null, 20, 3)] }), total(90, 5));
  const known = match(total(120, 6, { bowling: [bowl('Z', 24, 30, 2)] }), total(90, 5));
  for (const matches of [
    [unknown, known],
    [known, unknown],
  ]) {
    expect(playerStats(matches).bowling[0]).toMatchObject({
      matches: 2,
      balls: null,
      economy: null,
      runs: 50,
      wickets: 5,
      average: 10,
      best: { wickets: 3, runs: 20 },
    });
  }
});

test('an incomplete card counts its runs but gives no average', () => {
  const card = { batting: [bat('A', 30, 20)], complete: false };
  const stats = playerStats([match(total(120, 6, card), total(90, 5))]);
  expect(stats.batting[0]).toMatchObject({ runs: 30, average: null });
  expect(stats).toMatchObject({ matches: 1, withCards: 1, complete: 0 });
});

test('a result counts before it is confirmed', () => {
  const card = { batting: [bat('A', 30, 20)] };
  expect(playerStats([match(total(120, 6, card), total(90, 5), false)]).batting).toHaveLength(1);
});

test('unknown values sort last in both directions', () => {
  const rows = [1, null, 3];
  expect(sortBy(rows, (row) => row)).toEqual([3, 1, null]);
  expect(sortBy(rows, (row) => row, true)).toEqual([1, 3, null]);
});

test('a total with an unknown match in it is unknown, not too low', () => {
  const batting = [{ ...bat('A', 60, 40), runs: null, balls: null }];
  const bowling = [{ ...bowl('Z', 24, 30, 2), runs: null, wickets: null }];
  const stats = playerStats([
    match(
      total(180, 1, { batting: [bat('A', 60, 40)], bowling: [bowl('Z', 24, 30, 5)] }),
      total(90, 5),
    ),
    match(total(180, 1, { batting, bowling, complete: false }), total(90, 5)),
  ]);
  expect(stats.batting[0]).toMatchObject({
    matches: 2,
    runs: null,
    balls: null,
    highest: null,
    strikeRate: null,
    average: null,
    fifties: null,
    hundreds: null,
  });
  expect(stats.bowling[0]).toMatchObject({
    matches: 2,
    balls: 48,
    runs: null,
    wickets: null,
    best: null,
    economy: null,
    average: null,
    fiveWickets: null,
  });
});

test("a player's page has his own matches, with catches, and nobody else's", () => {
  const caught = { ...bat('B', 5, 5), howOut: 'caught', bowler: 'Z', fielder: 'R. Sharma' };
  const view = match(
    total(120, 1, { batting: [bat('Rohit Sharma', 30, 20)] }),
    total(90, 5, { batting: [caught], bowling: [bowl('Rohit Sharma', 6, 8, 1)] }),
  );
  const other = match(total(120, 1, { batting: [bat('Someone Else', 30, 20)] }), total(90, 5, {}));
  const reds = { name: 'Reds', squad: ['Rohit Sharma', 'New Man'] };
  expect(playerPage(reds, 'r. sharma', [view, other])).toMatchObject({
    name: 'Rohit Sharma',
    batting: { runs: 30, matches: 1 },
    bowling: { wickets: 1 },
    fielding: { catches: 1, stumpings: 0, runOuts: 0 },
    matches: [{ batting: { runs: 30 }, fielding: { catches: 1 } }],
  });
  expect(playerPage(reds, 'New Man', [view])).toMatchObject({ batting: null, matches: [] });
  expect(playerPage(reds, 'Nobody', [view])).toBeNull();
  expect(playerPage({ name: 'Blues', squad: [] }, 'Rohit Sharma', [view])).toBeNull();
});

test('nobody is called not out on a card that may have missed his wicket', () => {
  const card = { batting: [bat('A', 30, 20, false)] };
  const pageOf = (complete: boolean) =>
    playerPage({ name: 'Reds', squad: [] }, 'A', [
      match(total(120, 6, { ...card, complete }), total(90, 5)),
    ]);
  expect(pageOf(true)).toMatchObject({
    batting: { highestNotOut: true },
    matches: [{ notOut: true }],
  });
  expect(pageOf(false)).toMatchObject({
    batting: { highestNotOut: false },
    matches: [{ notOut: false }],
  });
});

test('a player page lists the newest match first and adds the matches up', () => {
  const played = (id: string, runs: number, updatedAt: string) => ({
    ...match(total(120, 1, { batting: [bat('A', runs, 20)] }), total(90, 5)),
    id,
    updatedAt,
  });
  const page = playerPage({ name: 'Reds', squad: [] }, 'A', [
    played('1', 10, '2027-01-01T10:00:00Z'),
    played('2', 30, '2027-01-02T10:00:00Z'),
  ]);
  expect(page?.matches.map((entry) => entry.match.id)).toEqual(['2', '1']);
  expect(page?.batting).toMatchObject({ runs: 40, highest: 30, average: 20 });
});
