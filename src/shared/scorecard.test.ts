import { describe, expect, test } from 'vitest';
import { nameFinder, playerKey } from './players';
import { scorecard } from './scorecard';
import { type BallEvent, type InningsEvent, parseOvers, type SetEvent } from './scoring';

const T20 = { overs: 20 };
const ONE_OVER = { overs: 1 };
const ball = (runs: number, more: Partial<BallEvent> = {}): BallEvent => ({
  type: 'ball',
  runs,
  ...more,
});
const by = { batter: 'A. One', bowler: 'Z. Quick' };

test('one player, however the game writes the name', () => {
  expect(playerKey('R. Sharma')).toBe(playerKey('ROHIT SHARMA'));
  expect(playerKey('J. Archer')).not.toBe(playerKey('J. Archie'));
  expect(playerKey('B. van der Merwe')).toBe('B VAN DER MERWE');
  expect(nameFinder(['Rohit Sharma'])('R. SHARMA')).toBe('Rohit Sharma');
  expect(nameFinder([])('R. SHARMA')).toBe('R. SHARMA');
});

describe('ball by ball', () => {
  test('runs, extras and wickets go to the right player', () => {
    const card = scorecard(
      [
        ball(4, by),
        ball(1, { ...by, extra: 'wide' }),
        ball(6, { ...by, extra: 'no-ball' }),
        ball(2, { ...by, extra: 'leg-bye' }),
        ball(0, { ...by, wicket: true, howOut: 'bowled' }),
        ball(1, {
          batter: 'B. Two',
          bowler: 'Z. Quick',
          wicket: true,
          out: 'C. Three',
          howOut: 'run out',
        }),
      ],
      T20,
    );
    expect(card.batting).toEqual([
      {
        name: 'A. One',
        runs: 10,
        balls: 4,
        fours: 1,
        sixes: 1,
        out: true,
        howOut: 'bowled',
        bowler: 'Z. Quick',
      },
      { name: 'B. Two', runs: 1, balls: 1, fours: 0, sixes: 0, out: false },
      { name: 'C. Three', runs: 0, balls: 0, fours: 0, sixes: 0, out: true, howOut: 'run out' },
    ]);
    // 4, 2 for the wide, 7 for the no-ball, nothing for the leg byes, 0 and 1.
    expect(card.bowling).toEqual([{ name: 'Z. Quick', balls: 4, runs: 14, wickets: 1 }]);
    expect(card).toMatchObject({ complete: false, typedIn: false });
  });

  test('complete once every ball has its players', () => {
    const partner = { batter: 'B. Two', bowler: 'Z. Quick' };
    const over = [ball(1, by), ...[0, 0, 0, 0].map((runs) => ball(runs, partner))];
    expect(scorecard([...over, ball(2, partner)], ONE_OVER)).toMatchObject({
      complete: true,
      extras: 0,
    });
    expect(scorecard([...over, ball(2)], ONE_OVER).complete).toBe(false);
  });
});

describe('from score bar readings', () => {
  const read = (
    runs: number,
    wickets: number,
    overs: string,
    batters: [string, number, number][],
    bowler: [string, string, number, number],
    over: BallEvent[] = [],
  ): SetEvent => ({
    type: 'set',
    runs,
    wickets,
    balls: parseOvers(overs),
    over,
    batters: batters.map(([name, r, b]) => ({ name, runs: r, balls: b })),
    bowler: { name: bowler[0], balls: parseOvers(bowler[1]), runs: bowler[2], wickets: bowler[3] },
  });

  test('boundaries count only when no ball was missed', () => {
    const one = read(
      4,
      0,
      '0.1',
      [
        ['A', 4, 1],
        ['B', 0, 0],
      ],
      ['Z', '0.1', 4, 0],
      [ball(4)],
    );
    const two = read(
      10,
      0,
      '0.2',
      [
        ['A', 10, 2],
        ['B', 0, 0],
      ],
      ['Z', '0.2', 10, 0],
    );
    const later = read(
      20,
      0,
      '0.5',
      [
        ['A', 20, 5],
        ['B', 0, 0],
      ],
      ['Z', '0.5', 20, 0],
    );
    expect(scorecard([one, two], T20).batting[0]).toMatchObject({ fours: 1, sixes: 1 });
    expect(scorecard([one, two, later], T20).batting[0]).toMatchObject({
      fours: null,
      sixes: null,
    });
  });

  test('a batter who leaves when a wicket falls is out', () => {
    const card = scorecard(
      [
        read(
          9,
          0,
          '0.4',
          [
            ['A', 9, 3],
            ['B', 0, 1],
          ],
          ['Z', '0.4', 9, 0],
        ),
        read(
          9,
          1,
          '0.5',
          [
            ['C', 0, 0],
            ['B', 0, 1],
          ],
          ['Z', '0.5', 9, 1],
        ),
      ],
      T20,
    );
    expect(card.batting.map(({ name, out }) => [name, out])).toEqual([
      ['A', true],
      ['B', false],
      ['C', false],
    ]);
  });

  test('when more was missed than one ball, nothing is made up', () => {
    const card = scorecard(
      [
        read(
          9,
          0,
          '0.4',
          [
            ['A', 9, 3],
            ['B', 0, 1],
          ],
          ['Z', '0.4', 9, 0],
        ),
        read(
          20,
          1,
          '1.5',
          [
            ['C', 0, 0],
            ['B', 4, 4],
          ],
          ['Y', '0.5', 7, 1],
        ),
      ],
      T20,
    );
    expect(card.batting[0]).toMatchObject({ runs: 9, balls: 3, fours: null, out: true });
    expect(card.complete).toBe(false);
  });

  test('boundaries are unknown when the innings went on after the batters were last seen', () => {
    const events: InningsEvent[] = [
      read(
        4,
        0,
        '0.2',
        [
          ['A', 4, 1],
          ['B', 0, 1],
        ],
        ['Z', '0.2', 4, 0],
      ),
      { type: 'set', runs: 20, wickets: 0, balls: 8 },
    ];
    const seen = scorecard(events.slice(0, 1), T20).batting;
    expect(seen.map(({ fours }) => fours)).toEqual([1, 0]);
    const later = scorecard(events, T20).batting;
    expect(later.map(({ fours, sixes }) => [fours, sixes])).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  test('when both batters are gone, neither has certain boundaries', () => {
    const card = scorecard(
      [
        read(
          4,
          0,
          '0.2',
          [
            ['A', 4, 1],
            ['B', 0, 1],
          ],
          ['Z', '0.2', 4, 0],
        ),
        read(
          30,
          2,
          '3.0',
          [
            ['C', 6, 5],
            ['D', 0, 0],
          ],
          ['Y', '1.0', 9, 1],
        ),
      ],
      T20,
    );
    expect(card.batting.slice(0, 2).map(({ fours, out }) => [fours, out])).toEqual([
      [null, true],
      [null, true],
    ]);
  });

  test("the bowler's last ball is worked out from the score", () => {
    const events: InningsEvent[] = [
      read(
        9,
        0,
        '0.5',
        [
          ['A', 9, 4],
          ['B', 0, 1],
        ],
        ['Z', '0.5', 9, 0],
      ),
      read(
        14,
        0,
        '1.1',
        [
          ['A', 9, 4],
          ['B', 5, 3],
        ],
        ['Y', '0.1', 1, 0],
        [ball(1)],
      ),
    ];
    expect(scorecard(events, T20).bowling).toEqual([
      { name: 'Z', balls: 6, runs: 13, wickets: 0 },
      { name: 'Y', balls: 1, runs: 1, wickets: 0 },
    ]);
  });
});

test('a typed in card replaces the rest and keeps its own word on being complete', () => {
  const card = scorecard(
    [
      { type: 'set', runs: 30, wickets: 0, balls: 6 },
      {
        type: 'card',
        batting: [{ name: 'A', runs: 28, balls: 6, fours: 4, sixes: 2, out: false }],
        bowling: [{ name: 'Z', balls: 6, runs: 30, wickets: 0 }],
        complete: true,
      },
    ],
    ONE_OVER,
  );
  expect(card).toMatchObject({ complete: true, extras: 2, typedIn: true });
});

test('balls after a card without overs leave those overs unknown', () => {
  const card = scorecard(
    [
      { type: 'set', runs: 20, wickets: 1, balls: 12 },
      {
        type: 'card',
        batting: [],
        bowling: [{ name: 'Z. Quick', balls: null, runs: 20, wickets: 1 }],
        complete: false,
      },
      { type: 'ball', runs: 4, batter: 'A. Opener', bowler: 'Z. Quick' },
    ],
    { overs: 20 },
  );
  expect(card.bowling).toEqual([{ name: 'Z. Quick', balls: null, runs: 24, wickets: 1 }]);
  expect(card).toMatchObject({ complete: false, typedIn: true });
});

test('unknown figures on a typed in card stay unknown until they are seen', () => {
  const card: InningsEvent = {
    type: 'card',
    complete: false,
    batting: [{ name: 'A', runs: null, balls: null, fours: null, sixes: null, out: false }],
    bowling: [{ name: 'Z', runs: null, balls: 6, wickets: null }],
  };
  const start: InningsEvent = { type: 'set', runs: 10, wickets: 0, balls: 6 };
  const next: InningsEvent = { type: 'ball', runs: 4, batter: 'A', bowler: 'Z' };
  const figures = (events: InningsEvent[]) => {
    const { batting, bowling } = scorecard(events, { overs: 20 });
    return [batting[0], bowling[0]];
  };
  expect(figures([start, card, next])).toMatchObject([
    { runs: null, balls: null, fours: null },
    { runs: null, balls: 7, wickets: null },
  ]);
  const batters = [{ name: 'A', runs: 14, balls: 7 }];
  expect(figures([start, card, { ...start, runs: 14, balls: 7, batters }])).toMatchObject([
    { runs: 14, balls: 7, fours: null },
    { runs: null },
  ]);
});

test('a run out at the other end does not count against the batter facing', () => {
  const runOut: InningsEvent = {
    type: 'ball',
    runs: 1,
    wicket: true,
    howOut: 'run out',
    batter: 'A',
    partnerOut: true,
  };
  expect(scorecard([runOut], { overs: 20 }).batting).toMatchObject([{ name: 'A', out: false }]);
  const named = scorecard([{ ...runOut, out: 'B' }], { overs: 20 }).batting;
  expect(named.map(({ name, out }) => [name, out])).toEqual([
    ['A', false],
    ['B', true],
  ]);
});

test('a boundary counted as 7, 8 or 9 could have been a four or a six', () => {
  const { batting } = scorecard(
    [
      { type: 'ball', runs: 4, batter: 'A' },
      { type: 'ball', runs: 8, batter: 'A' },
    ],
    { overs: 20 },
  );
  expect(batting[0]).toMatchObject({ runs: 12, balls: 2, fours: null, sixes: null });
});

test('a wicket keeps its bowler and fielder, but a run out has no bowler', () => {
  const wicket = (batter: string, howOut?: string) =>
    ball(0, { batter, bowler: 'Z. Quick', fielder: 'Y. Slip', wicket: true, howOut });
  const { batting } = scorecard([wicket('A', 'caught'), wicket('B', 'run out'), wicket('C')], T20);
  expect(batting.map(({ bowler, fielder }) => [bowler, fielder])).toEqual([
    ['Z. Quick', 'Y. Slip'],
    [undefined, 'Y. Slip'],
    [undefined, 'Y. Slip'],
  ]);
});
