import { expect, test } from 'vitest';
import { fullName, shortNames } from './players';

test('a full name is found in the squads, and never guessed between two players', () => {
  const players = ['Adam Test', 'Aaron Test', 'Ben Other'];
  expect(fullName('Adam Test', players)).toBe('Adam Test');
  expect(fullName('aaron test', players)).toBe('Aaron Test');
  expect(fullName('A. Test', players)).toBe('A. Test');
  expect(fullName('B. OTHER', players)).toBe('Ben Other');
});

test('last names, with an initial for team mates who share one', () => {
  const short = shortNames(['Nitish Kumar', 'Sanjay Kumar', 'Shadley van Schalkwyk', 'Ravi']);
  expect(short('Nitish Kumar')).toBe('N Kumar');
  expect(short('Shadley van Schalkwyk')).toBe('van Schalkwyk');
  expect(short('Ravi')).toBe('Ravi');
  expect(short('Kumar')).toBe('Kumar');
  expect(short('S. VAN SCHALKWYK')).toBe('VAN SCHALKWYK');
});
