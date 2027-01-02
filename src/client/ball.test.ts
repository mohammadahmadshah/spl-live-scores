import { expect, test } from 'vitest';
import { ballColour } from './ball';

test('fours, sixes, wides, no-balls and wickets each have their own colour', () => {
  const colour = (ball: object) => ballColour({ type: 'ball', runs: 0, ...ball });
  expect(colour({ runs: 4 })).toBe('ball-four');
  expect(colour({ runs: 6 })).toBe('ball-six');
  expect(colour({ runs: 8 })).toBe('ball-six');
  expect(colour({ extra: 'wide' })).toBe('ball-wide');
  expect(colour({ extra: 'no-ball', runs: 4 })).toBe('ball-no-ball');
  expect(colour({ wicket: true })).toBe('ball-wicket');
  expect(colour({ extra: 'wide', wicket: true })).toBe('ball-wicket');
});

test('other balls have no colour, also four leg-byes', () => {
  expect(ballColour({ type: 'ball', runs: 3 })).toBe('');
  expect(ballColour({ type: 'ball', runs: 4, extra: 'leg-bye' })).toBe('');
});
