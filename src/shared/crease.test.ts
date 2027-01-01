import { describe, expect, test } from 'vitest';
import { afterBall, type Crease, nextToName, rename, whoLeft } from './crease';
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
    const skipped: Crease = { ...both, skipped: ['partner'] };
    expect(nextToName([start, skipped], squad, bowlers, [])).toMatchObject({ place: 'bowler' });
  });

  test('a bowler from two overs ago can bowl again', () => {
    const unknown: Crease = { ...start, bowler: '', skipped: ['bowler'] };
    const asked = nextToName([start, unknown, { ...start, bowler: '' }], squad, bowlers, []);
    expect(asked).toEqual({ place: 'bowler', names: bowlers });
  });

  test('the last bowler is still left out after the score was set between overs', () => {
    const between = { ...start, bowler: '' };
    expect(nextToName([start, between, between], squad, bowlers, [])).toMatchObject({
      names: ['X', 'Y'],
    });
  });

  test('the same player typed with a space or other capitals is listed once, or left out', () => {
    const typed = { striker: 'ann ', partner: 'Bea', bowler: 'Zed ' };
    expect(
      nextToName([typed, { ...typed, bowler: '' }], [], ['Zed', 'Yan', 'yan ', ' '], []),
    ).toEqual({ place: 'bowler', names: ['Yan'] });
    const out = nextToName(
      [typed, { ...typed, partner: '' }],
      ['Ann', 'Bea', 'Cat', 'Dee'],
      [],
      ['DEE'],
    );
    expect(out).toEqual({ place: 'partner', names: ['Cat'] });
    // Two people, though a scorecard with initials would show them the same.
    const khans = ['Ahmed Khan', 'Asif Khan'];
    expect(nextToName([typed, { ...typed, bowler: '' }], [], khans, [])?.names).toEqual(khans);
  });

  test('a skipped place again only once somebody new comes on there', () => {
    const skipped: Crease = {
      striker: 'A',
      partner: '',
      bowler: '',
      skipped: ['partner', 'bowler'],
    };
    const ask = (crease: Crease) => nextToName([start, skipped, crease], squad, bowlers, [])?.place;
    expect(ask(skipped)).toBeUndefined();
    // The batters change ends, and so does the one without a name.
    const swapped = afterBall(skipped, ball(1), 0);
    expect(swapped).toEqual({
      striker: '',
      partner: 'A',
      bowler: '',
      skipped: ['striker', 'bowler'],
    });
    expect(ask(swapped)).toBeUndefined();
    expect(ask(afterBall(skipped, ball(0, { wicket: true }), 0))).toBe('striker');
    expect(ask(afterBall(skipped, ball(0), 5))).toBe('bowler');
  });
});

describe('naming someone outside a question', () => {
  const none = { striker: '', partner: '', bowler: '' };

  test('the first name does not start questions about the others', () => {
    const named = rename([none], { ...none, striker: 'A' });
    expect(named).toEqual([{ ...none, striker: 'A', skipped: ['partner', 'bowler'] }]);
  });

  test('a question about someone else stays', () => {
    const between = { ...start, bowler: '' };
    const named = rename([start, between], { ...between, striker: 'C' });
    expect(nextToName(named, ['C'], ['X'], [])).toEqual({ place: 'bowler', names: ['X'] });
  });

  test('emptying a name asks nothing', () => {
    expect(nextToName(rename([start], { ...start, partner: '' }), [], [], [])).toBeNull();
  });
});

test('who a wicket sent off', () => {
  expect(whoLeft(ball(0, { batter: 'A' }))).toEqual([]);
  expect(whoLeft(ball(0, { batter: 'A', wicket: true }))).toEqual(['A']);
  expect(whoLeft(ball(0, { batter: 'A', wicket: true, out: 'B' }))).toEqual(['B']);
  expect(whoLeft(ball(0, { batter: 'A', wicket: true, partnerOut: true }))).toEqual([]);
});
