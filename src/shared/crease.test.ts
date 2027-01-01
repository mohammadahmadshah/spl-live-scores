import { describe, expect, test } from 'vitest';
import { afterBall, nextToName } from './crease';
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

describe('who the scorer is asked about', () => {
  const squad = ['A', 'B', 'C', 'D'];
  const bowlers = ['X', 'Y', 'Z'];

  test('nobody, until someone has been named', () => {
    expect(nextToName([{ striker: '', partner: '', bowler: '' }], squad, bowlers, [])).toBeNull();
    expect(nextToName([start], squad, bowlers, [])).toBeNull();
  });

  test('the next batter, leaving out who is in and who is out', () => {
    const after = { ...start, striker: '' };
    expect(nextToName([start, after], squad, bowlers, [])).toEqual({
      place: 'striker',
      names: ['C', 'D'],
    });
    expect(nextToName([start, after], squad, bowlers, ['C'])).toMatchObject({ names: ['D'] });
  });

  test('the next bowler, leaving out who bowled the last over', () => {
    expect(nextToName([start, { ...start, bowler: '' }], squad, bowlers, [])).toEqual({
      place: 'bowler',
      names: ['X', 'Y'],
    });
  });

  test('the batter first when both are missing', () => {
    const both = { striker: 'B', partner: '', bowler: '' };
    expect(nextToName([start, both], squad, bowlers, [])).toMatchObject({ place: 'partner' });
    expect(nextToName([start, both], squad, bowlers, [], ['partner'])).toMatchObject({
      place: 'bowler',
    });
  });

  test('a bowler from two overs ago can bowl again', () => {
    const unknown = { ...start, bowler: '' };
    const asked = nextToName([start, unknown, unknown], squad, bowlers, []);
    expect(asked).toEqual({ place: 'bowler', names: bowlers });
  });
});
