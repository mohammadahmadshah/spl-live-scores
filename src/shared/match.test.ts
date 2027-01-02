import { describe, expect, test } from 'vitest';
import {
  ballsLeftInOver,
  finishedMatches,
  freshness,
  type MatchRecord,
  matchView,
  namesOf,
  overNumber,
  summariseOvers,
  topPlayers,
  unconfirmed,
} from './match';
import { type InningsEvent, parseOvers } from './scoring';
import { standings } from './standings';

const ball = (runs: number, more = {}): InningsEvent => ({ type: 'ball', runs, ...more });
const set = (runs: number, wickets: number, overs: string): InningsEvent => ({
  type: 'set',
  runs,
  wickets,
  balls: parseOvers(overs),
});
const balls = (...runs: number[]) => runs.map((value) => ball(value));
const record = (more: Partial<MatchRecord> = {}): MatchRecord => ({
  id: '1',
  group: 'A',
  teams: ['Reds', 'Blues'],
  overs: 20,
  innings: [],
  streams: {},
  ...more,
});
const T20 = { overs: 20 };
const overs = (...events: InningsEvent[]) => summariseOvers(events, T20).overs;

describe('overs', () => {
  test('ball by ball', () => {
    const list = overs(...balls(1, 4, 0, 1, 4, 1), ball(0, { extra: 'wide' }), ...balls(2));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ number: 1, runs: 11, wickets: 0 });
    expect(list[0]?.balls).toHaveLength(6);
  });

  test('an over with a wide keeps all seven deliveries', () => {
    const list = overs(...balls(1, 1), ball(0, { extra: 'wide' }), ...balls(1, 1, 1, 1));
    expect(list[0]).toMatchObject({ runs: 7 });
    expect(list[0]?.balls).toHaveLength(7);
  });

  test('scored over by over', () => {
    expect(overs(set(8, 0, '1'), set(13, 1, '2'))).toEqual([
      { number: 1, runs: 8, wickets: 0, balls: null, total: { runs: 8, wickets: 0 } },
      { number: 2, runs: 5, wickets: 1, balls: null, total: { runs: 13, wickets: 1 } },
    ]);
  });

  test('a late start leaves out the overs nobody scored', () => {
    const list = overs(set(52, 2, '7.3'), ...balls(1, 1, 1), ...balls(1, 0, 0, 0, 0, 1));
    expect(list.map(({ number, runs }) => [number, runs])).toEqual([[9, 2]]);
  });

  test('a correction drops the overs it contradicts', () => {
    const two = [...balls(1, 1, 1, 1, 1, 1), ...balls(2, 2, 2, 2, 2, 2)];
    expect(overs(...two, set(6, 0, '1')).map(({ number }) => number)).toEqual([1]);
    expect(overs(...two, set(17, 0, '2')).map(({ number }) => number)).toEqual([1]);
    expect(overs(...two, set(4, 0, '2'))).toEqual([]);
  });

  test('the last ball the score bar never shows is worked out', () => {
    const read = (runs: number, wickets: number, at: string, ...over: InningsEvent[]) =>
      ({ ...set(runs, wickets, at), over }) as InningsEvent;
    const five = read(9, 0, '0.5', ...balls(1, 4, 0, 4, 0));
    const [first] = overs(five, read(15, 0, '1.0'));
    expect(first).toMatchObject({ runs: 15, wickets: 0 });
    expect(first?.balls?.map((b) => b.runs)).toEqual([1, 4, 0, 4, 0, 6]);
    // The next reading is already one ball into the new over.
    expect(overs(five, read(11, 1, '1.1', ball(2)))[0]).toMatchObject({ runs: 9, wickets: 1 });
    // Two balls missed: the runs are certain, the balls are not.
    const four = read(9, 0, '0.4', ...balls(1, 4, 0, 4));
    expect(overs(four, read(15, 0, '1.0'))[0]).toMatchObject({ runs: 15, balls: null });
  });

  test('a list of balls that does not fit the score is ignored', () => {
    const wrong = { ...set(5, 0, '0.2'), over: balls(4, 4) } as InningsEvent;
    expect(summariseOvers([wrong], T20).state.thisOver).toEqual([]);
  });

  test('ending an innings whose last ball was not seen', () => {
    const end: InningsEvent = { type: 'end' };
    const after = (...events: InningsEvent[]) => summariseOvers(events, T20).state;
    expect(after(set(95, 9, '9.1'), end)).toMatchObject({ wickets: 10, end: 'all-out' });
    expect(after(set(161, 8, '19.5'), end)).toMatchObject({ balls: 120, end: 'overs-complete' });
  });

  test('the over number', () => {
    const at = (...events: InningsEvent[]) => overNumber(summariseOvers(events, T20).state);
    expect(at()).toBe(1);
    expect(at(...balls(0, 0, 0, 0, 0, 0))).toBe(1);
    expect(at(...balls(0, 0, 0, 0, 0, 0), ball(0, { extra: 'wide' }))).toBe(2);
    expect(at(...balls(0, 0, 0, 0, 0, 0, 1))).toBe(2);
  });
});

test('balls left in the over', () => {
  const left = (...events: InningsEvent[]) => ballsLeftInOver(summariseOvers(events, T20).state);
  expect(left()).toBe(6);
  expect(left(...balls(1, 1), ball(0, { extra: 'wide' }))).toBe(4);
  expect(left(...balls(1, 1, 1, 1, 1, 1))).toBe(0);
  expect(left(set(118, 4, '13.4'))).toBe(2);
  expect(left(set(118, 4, '13.4'), ball(1))).toBe(1);
});

describe('a match from start to finish', () => {
  const reds = { team: 'Reds', events: [set(164, 6, '20')] };

  test('not started', () => {
    expect(matchView(record())).toMatchObject({ status: 'upcoming', target: null, chase: null });
  });

  test('first innings', () => {
    const view = matchView(record({ innings: [{ team: 'Reds', events: balls(4, 1) }] }));
    expect(view).toMatchObject({ status: 'live', target: null });
    expect(view.innings[0]).toMatchObject({ runs: 5, balls: 2, runRate: 15 });
  });

  test('innings break, with or without the second innings opened', () => {
    expect(matchView(record({ innings: [reds] }))).toMatchObject({
      status: 'innings-break',
      target: 165,
    });
    const opened = [reds, { team: 'Blues', events: [] }];
    expect(matchView(record({ innings: opened })).status).toBe('innings-break');
  });

  test('chase', () => {
    const innings = [reds, { team: 'Blues', events: [set(118, 4, '13.4')] }];
    const view = matchView(record({ innings }));
    expect(view.status).toBe('live');
    expect(view.chase).toMatchObject({ runs: 47, balls: 38 });
  });

  test('finished', () => {
    const innings = [reds, { team: 'Blues', events: [set(165, 7, '19.2')] }];
    expect(matchView(record({ innings }))).toMatchObject({
      status: 'finished',
      result: { team: 'Blues', winner: 'second', byWickets: 3 },
    });
  });

  test('level scores wait for the super over', () => {
    const innings = [reds, { team: 'Blues', events: [set(164, 9, '20')] }];
    expect(matchView(record({ innings }))).toMatchObject({ status: 'super-over', result: null });
    expect(matchView(record({ innings, superOverWinner: 'Reds' }))).toMatchObject({
      status: 'finished',
      result: { team: 'Reds', bySuperOver: true },
    });
  });

  test('no result', () => {
    const view = matchView(record({ innings: [reds], noResult: true }));
    expect(view).toMatchObject({ status: 'finished', result: null, noResult: true });
  });

  test('refuses records that make no sense', () => {
    const started = { team: 'Reds', events: balls(1) };
    const other = { team: 'Blues', events: balls(1) };
    expect(() => matchView(record({ innings: [{ team: 'Golds', events: [] }] }))).toThrow('Golds');
    expect(() => matchView(record({ innings: [reds, reds] }))).toThrow('twice');
    expect(() => matchView(record({ innings: [started, other] }))).toThrow('not ended');
  });

  test('the age of the score', () => {
    const now = new Date('2027-01-01T10:00:30Z');
    const updated = record({ updatedAt: '2027-01-01T10:00:18Z' });
    expect(matchView(updated, now).secondsSinceUpdate).toBe(12);
    expect(matchView(record(), now).secondsSinceUpdate).toBeNull();
  });
});

test('how far a score can be trusted', () => {
  expect(freshness({ status: 'live' }, 119)).toBe('live');
  expect(freshness({ status: 'live' }, 7 * 60)).toBe('behind');
  expect(freshness({ status: 'live' }, 20 * 60)).toBe('lost');
  expect(freshness({ status: 'live' }, null)).toBe('live');
  expect(freshness({ status: 'innings-break' }, 9000)).toBe('live');
});

test('results reach the table before they are confirmed', () => {
  const innings = [
    { team: 'Blues', events: [set(150, 5, '20')] },
    { team: 'Reds', events: [set(150, 5, '20')] },
  ];
  const tied = record({ innings, superOverWinner: 'Reds' });
  const table = standings(
    ['Reds', 'Blues'],
    finishedMatches([matchView(tied), matchView(record({ noResult: true, confirmed: true }))]),
  );
  expect(table[0]).toMatchObject({ team: 'Reds', won: 1, noResult: 1, points: 3 });
});

test('a match without a result does not reach the table', () => {
  const blues = { team: 'Blues', events: [set(150, 5, '20')] };
  const ended = (runs: number, events: InningsEvent[] = []) =>
    matchView(
      record({ innings: [blues, { team: 'Reds', events: [set(runs, 5, '19'), ...events] }] }),
    );
  const level = matchView(
    record({ innings: [blues, { team: 'Reds', events: [set(150, 5, '20')] }] }),
  );
  const notSeen = ended(140, [{ type: 'end', assumed: true }]);
  expect([ended(140).status, level.status, notSeen.status]).toEqual([
    'live',
    'super-over',
    'finished',
  ]);
  expect(finishedMatches([matchView(record({})), ended(140), level, notSeen])).toEqual([]);
  expect(unconfirmed([ended(140), level, notSeen])).toEqual([]);
});

test('names the results nobody has checked', () => {
  const none = matchView(record({ noResult: true }));
  const checked = matchView(record({ noResult: true, confirmed: true }));
  expect(unconfirmed([none, checked])).toEqual([{ id: none.id, teams: none.teams }]);
});

test('the over in which the match ends is kept', () => {
  const first = { team: 'Blues', events: [set(10, 10, '3')] };
  const six: InningsEvent = { type: 'ball', runs: 6 };
  const wide: InningsEvent = { type: 'ball', runs: 0, extra: 'wide' };
  const oversOf = (...events: InningsEvent[]) =>
    matchView(record({ innings: [first, { team: 'Reds', events }] })).innings[1]?.overs.filter(
      ({ number }) => number > 1,
    );
  const total = { runs: 11, wickets: 0 };
  expect(oversOf(set(4, 0, '1'), wide, six)).toEqual([
    { number: 2, runs: 7, wickets: 0, balls: [wide, six], total },
  ]);
  // Won off a wide, before a ball of the over counted.
  expect(oversOf(set(10, 0, '1'), wide)).toMatchObject([{ number: 2, runs: 1, total }]);
  // Set straight to the winning score, so nobody knows how it got there.
  expect(oversOf(set(4, 0, '1'), set(11, 0, '1.3'))).toEqual([]);
});

test('a scorecard added after the end does not repeat the last over', () => {
  const card: InningsEvent = { type: 'card', batting: [], bowling: [], complete: false };
  const list = overs(set(100, 3, '19'), ...balls(1, 1, 1, 1, 1), { type: 'end' }, card);
  expect(list.filter(({ number }) => number === 20)).toHaveLength(1);
});

test('the best players leave out unknown figures, and an unknown number loses a tie', () => {
  const batter = (name: string, runs: number | null, balls: number | null) => ({
    name,
    runs,
    balls,
    fours: null,
    sixes: null,
    out: false,
  });
  const bowler = (name: string, wickets: number | null, runs: number | null) => ({
    name,
    balls: 24,
    runs,
    wickets,
  });
  const card = {
    complete: false,
    typedIn: true,
    extras: null,
    batting: [
      batter('A', null, 9),
      batter('B', 30, null),
      batter('C', 30, 20),
      batter('D', 31, 40),
    ],
    bowling: [bowler('V', null, 9), bowler('W', 0, 9), bowler('X', 2, null), bowler('Y', 2, 30)],
  };
  const { batters, bowlers } = topPlayers({ card });
  expect(batters.map(({ name }) => name)).toEqual(['D', 'C', 'B']);
  expect(bowlers.map(({ name }) => name)).toEqual(['Y', 'X']);
});

test("the bowler and the fielder get the squad's spelling", () => {
  const out = ball(0, {
    wicket: true,
    howOut: 'caught',
    batter: 'A',
    bowler: 'Z. X',
    fielder: 'Y. W',
  });
  const view = matchView(
    record({
      innings: [{ team: 'Reds', events: [out] }],
      squads: [[], ['Zed X', 'Yan W']],
    }),
  );
  expect(view.innings[0]?.card?.batting[0]).toMatchObject({ bowler: 'Zed X', fielder: 'Yan W' });
});

test('the names of a team include whoever only took a catch', () => {
  const out = ball(0, {
    wicket: true,
    howOut: 'caught',
    batter: 'A',
    bowler: 'N X',
    fielder: 'S X',
  });
  const view = matchView(record({ innings: [{ team: 'Reds', events: [out] }] }));
  expect(namesOf(view, 'Reds')).toEqual(['A']);
  expect(new Set(namesOf(view, 'Blues'))).toEqual(new Set(['N X', 'S X']));
});
