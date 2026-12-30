import { describe, expect, test } from 'vitest';
import {
  type BallEvent,
  chase,
  formatOvers,
  type InningsEvent,
  matchResult,
  parseOvers,
  possibleDismissals,
  runRate,
  scoreInnings,
} from './scoring';

const T20 = { overs: 20 };
const ball = (runs = 0, rest: Partial<BallEvent> = {}): BallEvent => ({
  type: 'ball',
  runs,
  ...rest,
});
const set = (runs: number, wickets: number, overs: string): InningsEvent => ({
  type: 'set',
  runs,
  wickets,
  balls: parseOvers(overs),
});

describe('deliveries', () => {
  test('runs off the bat', () => {
    expect(scoreInnings([ball(1), ball(4), ball(6), ball()], T20)).toMatchObject({
      runs: 11,
      balls: 4,
      extras: 0,
    });
  });

  test.each([
    ['wide', ball(0, { extra: 'wide' }), { runs: 1, balls: 0, extras: 1 }],
    ['wide with two run', ball(2, { extra: 'wide' }), { runs: 3, balls: 0, extras: 3 }],
    ['no-ball hit for six', ball(6, { extra: 'no-ball' }), { runs: 7, balls: 0, extras: 1 }],
    [
      'no-ball with byes',
      ball(2, { extra: 'no-ball', offBat: false }),
      { runs: 3, balls: 0, extras: 3 },
    ],
    ['byes', ball(4, { extra: 'bye' }), { runs: 4, balls: 1, extras: 4 }],
    ['leg byes', ball(1, { extra: 'leg-bye' }), { runs: 1, balls: 1, extras: 1 }],
    ['wicket', ball(0, { wicket: true }), { runs: 0, balls: 1, wickets: 1 }],
    ['run out going for a second', ball(1, { wicket: true }), { runs: 1, balls: 1, wickets: 1 }],
    [
      'stumped off a wide',
      ball(0, { extra: 'wide', wicket: true }),
      { runs: 1, balls: 0, wickets: 1 },
    ],
  ])('%s', (_name, event, expected) => {
    expect(scoreInnings([event], T20)).toMatchObject(expected);
  });

  test('rejects impossible runs', () => {
    expect(() => scoreInnings([ball(-1)], T20)).toThrow('whole number');
    expect(() => scoreInnings([ball(1.5)], T20)).toThrow('whole number');
  });
});

describe('overs', () => {
  const over = [ball(1), ball(), ball(4), ball(0, { extra: 'wide' }), ball(), ball(2), ball(1)];

  test('a wide makes the over seven deliveries long', () => {
    const state = scoreInnings(over, T20);
    expect(formatOvers(state.balls)).toBe('1.0');
    expect(state.thisOver).toHaveLength(7);
  });

  test('the next ball starts a new over', () => {
    expect(scoreInnings([...over, ball(6)], T20).thisOver).toEqual([ball(6)]);
  });

  test('an over can start with a wide', () => {
    const wide = ball(0, { extra: 'wide' });
    const state = scoreInnings([...over, wide, ball(3)], T20);
    expect(state.thisOver).toEqual([wide, ball(3)]);
    expect(formatOvers(state.balls)).toBe('1.1');
  });

  test('an innings can start with several wides', () => {
    const wide = ball(0, { extra: 'wide' });
    expect(scoreInnings([wide, wide, ball(1)], T20).thisOver).toHaveLength(3);
  });

  test('reads and writes overs', () => {
    expect(parseOvers('11.2')).toBe(68);
    expect(parseOvers('20')).toBe(120);
    expect(formatOvers(68)).toBe('11.2');
    for (const bad of ['11.6', '11.', 'abc', '', '-1', '1.25']) {
      expect(() => parseOvers(bad), bad).toThrow('Write overs');
    }
  });
});

describe('end of an innings', () => {
  test('all out', () => {
    const state = scoreInnings(Array(10).fill(ball(0, { wicket: true })), T20);
    expect(state).toMatchObject({ wickets: 10, balls: 10, end: 'all-out' });
  });

  test('overs complete, but not on a wide', () => {
    const almost = set(150, 4, '19.5');
    expect(scoreInnings([almost, ball(0, { extra: 'wide' })], T20).end).toBeNull();
    expect(scoreInnings([almost, ball(1)], T20).end).toBe('overs-complete');
  });

  test('target reached in the middle of an over, even on a wide', () => {
    const rules = { overs: 20, target: 143 };
    const state = scoreInnings([set(142, 7, '17.2'), ball(0, { extra: 'wide' })], rules);
    expect(state).toMatchObject({ runs: 143, end: 'target-reached' });
  });

  test('the winning run counts even if a tenth wicket falls on the same ball', () => {
    const rules = { overs: 20, target: 100 };
    expect(scoreInnings([set(98, 9, '19.0'), ball(2, { wicket: true })], rules).end).toBe(
      'target-reached',
    );
  });

  test('no more balls after the end, but a correction reopens it', () => {
    const finished = [set(150, 4, '20.0')];
    expect(() => scoreInnings([...finished, ball(1)], T20)).toThrow('has ended');
    expect(scoreInnings([...finished, set(149, 4, '19.5'), ball(1)], T20).runs).toBe(150);
  });
});

describe('setting the score', () => {
  test('joining late, then scoring ball by ball', () => {
    expect(scoreInnings([set(47, 2, '6.3'), ball(4), ball(1)], T20)).toMatchObject({
      runs: 52,
      wickets: 2,
      balls: 41,
    });
  });

  test('scoring only at the end of each over', () => {
    const state = scoreInnings([set(8, 0, '1.0'), set(15, 1, '2.0'), set(31, 1, '3.0')], T20);
    expect(state).toMatchObject({ runs: 31, wickets: 1, balls: 18 });
  });

  test('a new over starts cleanly after setting a full over', () => {
    expect(scoreInnings([set(8, 0, '1.0'), ball(4)], T20).thisOver).toEqual([ball(4)]);
  });

  test('rejects impossible scores', () => {
    expect(() => scoreInnings([set(10, 11, '5.0')], T20)).toThrow('Wickets');
    expect(() => scoreInnings([set(10, 1, '20.1')], T20)).toThrow('Overs');
    expect(() => scoreInnings([set(-1, 0, '1.0')], T20)).toThrow('Runs');
  });
});

test('undo: dropping the last event removes everything it did', () => {
  const six = [ball(1), ball(1), ball(1), ball(1), ball(1), ball(1)];
  const lastBall = [...six, ball(0, { extra: 'wide', wicket: true })];
  expect(scoreInnings(lastBall, T20)).toMatchObject({ runs: 7, wickets: 1, extras: 1 });
  expect(scoreInnings(lastBall.slice(0, -1), T20)).toEqual({
    runs: 6,
    wickets: 0,
    balls: 6,
    extras: 0,
    thisOver: six,
    freeHit: false,
    end: null,
  });
});

describe('rates and results', () => {
  test('run rate', () => {
    expect(runRate(0, 0)).toBeNull();
    expect(runRate(142, 82)).toBeCloseTo(10.39, 2);
  });

  test('what a chase needs', () => {
    const rules = { overs: 20, target: 218 };
    expect(chase(scoreInnings([set(70, 7, '11.4')], rules), rules)).toEqual({
      runs: 148,
      balls: 50,
      requiredRate: 17.76,
    });
    expect(chase(scoreInnings([set(218, 7, '19.0')], rules), rules)).toBeNull();
    expect(chase(scoreInnings([ball(1)], T20), T20)).toBeNull();
  });

  const total = (runs: number, wickets: number, overs: string) => ({
    runs,
    wickets,
    balls: parseOvers(overs),
  });

  test('results', () => {
    expect(matchResult(total(142, 7, '20'), total(143, 7, '17.3'), 20)).toEqual({
      winner: 'second',
      byWickets: 3,
      ballsLeft: 15,
    });
    expect(matchResult(total(217, 5, '20'), total(105, 10, '18.2'), 20)).toEqual({
      winner: 'first',
      byRuns: 112,
    });
  });

  test('level scores go to a super over', () => {
    const level = [total(150, 5, '20'), total(150, 9, '20'), 20] as const;
    expect(matchResult(...level)).toBeNull();
    expect(matchResult(...level, 'second')).toEqual({ winner: 'second', bySuperOver: true });
    expect(matchResult(total(151, 5, '20'), total(150, 9, '20'), 20, 'second')).toEqual({
      winner: 'first',
      byRuns: 1,
    });
  });
});

describe('free hits', () => {
  const over = (...events: InningsEvent[]) => scoreInnings(events, T20).freeHit;
  const noBall = ball(0, { extra: 'no-ball' });
  const wide = ball(0, { extra: 'wide' });

  test('follow a no-ball, and last until a ball counts', () => {
    expect(over()).toBe(false);
    expect(over(ball(1), noBall)).toBe(true);
    expect(over(noBall, wide)).toBe(true);
    expect(over(noBall, noBall)).toBe(true);
    expect(over(noBall, ball(0))).toBe(false);
    expect(over(noBall, ball(1, { extra: 'bye' }), wide)).toBe(false);
    expect(over(wide)).toBe(false);
    // Correcting the runs does not use it up, but a score after another ball does.
    const corrected = (overs: string): InningsEvent =>
      ({ ...set(9, 0, overs), correction: true }) as InningsEvent;
    expect(over(ball(1), noBall, corrected('0.1'))).toBe(true);
    // Somebody else takes over at the same score.
    expect(over(ball(1), noBall, corrected('0.1'), set(9, 0, '0.1'))).toBe(true);
    // The same with a wide in between, which is then all that is known of the over.
    const takeOver = { ...set(10, 0, '0'), over: [wide] } as InningsEvent;
    expect(over(noBall, corrected('0'), wide, takeOver)).toBe(true);
    expect(over(ball(1), noBall, corrected('0.2'))).toBe(false);
  });

  test('leave only a run out', () => {
    expect(possibleDismissals(undefined, true)).toEqual(['run out']);
    expect(possibleDismissals('wide', true)).toEqual(['run out']);
    expect(possibleDismissals('no-ball', false)).toEqual(['run out']);
    expect(possibleDismissals('wide', false)).not.toContain('bowled');
    expect(possibleDismissals(undefined, false)).toContain('bowled');
  });
});
