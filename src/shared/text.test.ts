import { expect, test } from 'vitest';
import { type MatchRecord, matchView } from './match';
import { type BallEvent, parseOvers } from './scoring';
import {
  ageText,
  ballText,
  comparisonText,
  dismissalText,
  overText,
  scoreText,
  shareText,
  situationText,
} from './text';

const ball = (runs: number, more: Partial<BallEvent> = {}): BallEvent => ({
  type: 'ball',
  runs,
  ...more,
});
const total = (runs: number, wickets: number, overs: string) => [
  { type: 'set' as const, runs, wickets, balls: parseOvers(overs) },
];
const match = (more: Partial<MatchRecord> = {}) =>
  matchView({
    id: '1',
    group: 'C',
    teams: ['Reds', 'Blues'],
    overs: 20,
    innings: [],
    streams: {},
    ...more,
  });
const innings = (runs: number, wickets: number, overs: string) => [
  { team: 'Reds', events: total(164, 6, '20') },
  { team: 'Blues', events: total(runs, wickets, overs) },
];

test('each kind of ball', () => {
  expect(ballText(ball(0))).toBe('0');
  expect(ballText(ball(4))).toBe('4');
  expect(ballText(ball(0, { wicket: true }))).toBe('W');
  expect(ballText(ball(1, { wicket: true }))).toBe('1W');
  expect(ballText(ball(0, { extra: 'wide' }))).toBe('Wd');
  expect(ballText(ball(1, { extra: 'wide' }))).toBe('2Wd');
  expect(ballText(ball(0, { extra: 'wide', wicket: true }))).toBe('WdW');
  expect(ballText(ball(4, { extra: 'no-ball' }))).toBe('5Nb');
  expect(ballText(ball(1, { extra: 'leg-bye' }))).toBe('1Lb');
});

test('an over in words', () => {
  expect(overText([ball(1), ball(4), ball(0, { wicket: true }), ball(0)])).toBe('5 runs, 1 wicket');
  expect(overText([ball(0, { extra: 'wide' })])).toBe('1 run');
});

test('scores and ages', () => {
  expect(scoreText({ runs: 105, wickets: 10 })).toBe('105 all out');
  expect([2, 12, 60, 540, 7200, 90000].map(ageText)).toEqual([
    'just now',
    '12 seconds ago',
    '1 minute ago',
    '9 minutes ago',
    '2 hours ago',
    '1 day ago',
  ]);
});

test('where the match stands', () => {
  const first = { innings: innings(0, 0, '0').slice(0, 1) };
  expect(situationText(match())).toBeNull();
  expect(situationText(match(first))).toBe('Blues need 165 to win, at 8.25 an over');
  expect(situationText(match({ innings: innings(118, 4, '13.4') }))).toBe(
    'Blues need 47 runs from 38 balls',
  );
  expect(situationText(match({ innings: innings(164, 4, '19.5') }))).toBe(
    'Blues need 1 run from 1 ball',
  );
  expect(situationText(match({ innings: innings(165, 7, '19.5') }))).toBe(
    'Blues won by 3 wickets with 1 ball left',
  );
  expect(situationText(match({ innings: innings(163, 7, '20') }))).toBe('Reds won by 1 run');
  const level = { innings: innings(164, 7, '20') };
  expect(situationText(match(level))).toBe('Scores level. A super over decides it.');
  expect(situationText(match({ ...level, superOverWinner: 'Blues' }))).toBe(
    'Blues won the super over',
  );
  expect(situationText(match({ noResult: true }))).toBe('No result');
});

test('link previews', () => {
  expect(shareText(match())).toEqual({
    title: 'Reds v Blues',
    description: 'Group C: Reds v Blues',
  });
  expect(shareText(match({ innings: innings(118, 4, '13.4') }))).toEqual({
    title: 'Reds 164/6 (20.0), Blues 118/4 (13.4)',
    description: 'Group C: Reds v Blues. Blues need 47 runs from 38 balls',
  });
});

test('the sides are compared only during the chase', () => {
  const compare = (second: ReturnType<typeof total>, more: Partial<MatchRecord> = {}) => {
    const first = [...total(8, 1, '1'), ...total(150, 5, '20')];
    const view = match({
      innings: [
        { team: 'Reds', events: first },
        { team: 'Blues', events: second },
      ],
      ...more,
    });
    const [a, b] = view.innings;
    if (!a) throw new Error('No innings');
    return comparisonText(view, a, b);
  };
  const heading = (...second: ReturnType<typeof total>) => compare(second);
  expect(heading(...total(12, 0, '1'))).toEqual({
    title: 'Blues are 4 runs ahead of Reds at this stage',
    detail: 'After 1 over: Blues 12/0, Reds 8/1',
  });
  expect(heading(...total(8, 0, '1')).title).toContain('Level');
  const plain = { title: 'Runs in each over', detail: null };
  expect(compare(total(12, 0, '1'), { noResult: true })).toEqual(plain);
  // Won, lost, and level with a super over to come.
  expect(heading(...total(12, 0, '1'), ...total(151, 2, '18'))).toEqual(plain);
  expect(heading(...total(12, 0, '1'), ...total(120, 10, '18'))).toEqual(plain);
  expect(heading(...total(12, 0, '1'), ...total(150, 10, '18'))).toEqual(plain);
});

test('a dismissal says who took the wicket', () => {
  const out = (howOut?: string, more = {}) =>
    dismissalText({
      name: 'A',
      runs: 1,
      balls: 1,
      fours: 0,
      sixes: 0,
      out: true,
      howOut,
      ...more,
    });
  const both = { bowler: 'Z. Quick', fielder: 'Y. Slip' };
  expect(out('bowled', both)).toBe('b Z. Quick');
  expect(out('caught', both)).toBe('c Y. Slip b Z. Quick');
  expect(out('caught', { bowler: 'Z. Quick', fielder: 'Z. Quick' })).toBe('c & b Z. Quick');
  expect(out('caught', { bowler: 'Z. Quick', fielder: 'z quick' })).toBe('c & b Z. Quick');
  expect(out('caught', { bowler: 'Z. Quick' })).toBe('caught b Z. Quick');
  expect(out('stumped', both)).toBe('st Y. Slip b Z. Quick');
  expect(out('lbw', { bowler: 'Z. Quick' })).toBe('lbw b Z. Quick');
  expect(out('run out', { fielder: 'Y. Slip' })).toBe('run out (Y. Slip)');
  expect([out('bowled'), out('caught'), out('run out'), out()]).toEqual([
    'bowled',
    'caught',
    'run out',
    'out',
  ]);
});
