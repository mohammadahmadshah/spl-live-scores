import { expect, test } from 'vitest';
import { fullName } from './players';

test('a full name is found in the squads, and never guessed between two players', () => {
  const players = ['Adam Test', 'Aaron Test', 'Ben Other'];
  expect(fullName('Adam Test', players)).toBe('Adam Test');
  expect(fullName('aaron test', players)).toBe('Aaron Test');
  expect(fullName('A. Test', players)).toBe('A. Test');
  expect(fullName('B. OTHER', players)).toBe('Ben Other');
});
