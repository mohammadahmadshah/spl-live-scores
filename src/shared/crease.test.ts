import { expect, test } from 'vitest';
import { afterBall } from './crease';
import type { BallEvent } from './scoring';

const start = { striker: 'A', partner: 'B', bowler: 'Z' };
const ball = (runs: number, more: Partial<BallEvent> = {}): BallEvent => ({
  type: 'ball',
  runs,
  ...more,
});

test('odd runs change the strike', () => {
  expect(afterBall(start, ball(1), 0)).toMatchObject({ striker: 'B', partner: 'A' });
  expect(afterBall(start, ball(4), 0)).toEqual(start);
  expect(afterBall(start, ball(0, { extra: 'wide' }), 0)).toEqual(start);
  expect(afterBall(start, ball(1, { extra: 'leg-bye' }), 0)).toMatchObject({ striker: 'B' });
  expect(afterBall(start, ball(5), 0)).toMatchObject({ striker: 'B' });
  // The game's wrong count of a boundary, which nobody ran.
  expect(afterBall(start, ball(7), 0)).toEqual(start);
  expect(afterBall(start, ball(9), 0)).toEqual(start);
});

test('the over ending changes the strike and asks for a bowler', () => {
  expect(afterBall(start, ball(0), 5)).toEqual({ striker: 'B', partner: 'A', bowler: '' });
  expect(afterBall(start, ball(1), 5)).toEqual({ striker: 'A', partner: 'B', bowler: '' });
  expect(afterBall(start, ball(0, { extra: 'wide' }), 5)).toEqual(start);
});

test('a wicket leaves a place for the next batter', () => {
  expect(afterBall(start, ball(0, { wicket: true }), 0)).toMatchObject({ striker: '' });
  const runOut = ball(0, { wicket: true, out: 'B', howOut: 'run out' });
  expect(afterBall(start, runOut, 0)).toMatchObject({ striker: 'A', partner: '' });
});

test('the batter at the other end can be run out without a name', () => {
  const runOut = ball(0, { wicket: true, partnerOut: true, howOut: 'run out' });
  expect(afterBall({ ...start, partner: '' }, runOut, 0)).toMatchObject({
    striker: 'A',
    partner: '',
  });
});
