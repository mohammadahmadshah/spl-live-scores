import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MatchResponse } from '../shared/api';
import type { Change } from '../shared/history';
import type { InningsEvent } from '../shared/scoring';
import type { ScoreUpdate } from '../shared/updates';
import { hash, newToken } from './access';
import { createApp } from './app';
import { createStore, type SourceKind, type Store } from './store';
import { testContext, testDatabase } from './testing';

const app = createApp();
let DB: ReturnType<typeof testDatabase>;
let store: Store;
let requests = 0;
let context: ReturnType<typeof testContext>;

beforeEach(async () => {
  DB = testDatabase();
  context = testContext();
  store = createStore(DB);
  await store.saveTeam(null, { name: 'Reds', group: 'A', squad: [] });
  await store.saveTeam(null, { name: 'Blues', group: 'A', squad: [] });
  const fixture = {
    stage: 'group' as const,
    group: 'A',
    teamA: 1,
    teamB: 2,
    overs: 20,
    startsAt: null,
  };
  await store.saveFixture(null, { ...fixture, streamA: null, streamB: null });
});

afterEach(() => {
  vi.useRealTimers();
});

async function source(kind: SourceKind, name: string) {
  const token = newToken();
  const { id, code } = await store.addSource(kind, name, await hash(token), 'active');
  const send = async (event: ScoreUpdate['event'], more: object = {}, match = 1) => {
    const response = await app.request(
      `/api/matches/${match}/scores`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ requestId: `r${requests++}`, team: 'Reds', event, ...more }),
      },
      { DB },
      context,
    );
    const body = (await response.json()) as MatchResponse & { error?: string };
    return { status: response.status, ...body };
  };
  return { id, code, send };
}
const set = (runs: number, wickets: number, balls: number, more = {}): InningsEvent => ({
  type: 'set',
  runs,
  wickets,
  balls,
  ...more,
});

describe('access', () => {
  test('nothing gets in without a working link', async () => {
    const post = (headers = {}) =>
      app.request(
        '/api/matches/1/scores',
        { method: 'POST', headers, body: '{}' },
        { DB },
        context,
      );
    expect((await post()).status).toBe(401);
    expect((await post({ Authorization: `Bearer ${newToken()}` })).status).toBe(401);
    const { id, code, send } = await source('scorer', 'Sam');
    expect((await send({ type: 'ball', runs: 1 })).status).toBe(200);
    await store.setSourceStatus(id, code, 'off');
    expect((await send({ type: 'ball', runs: 1 })).status).toBe(401);
  });

  test('a waiting scorer cannot score yet', async () => {
    const { id, code, send } = await source('scorer', 'Sam');
    await store.setSourceStatus(id, code, 'requested');
    expect((await send({ type: 'ball', runs: 1 })).status).toBe(401);
  });
});

test('refuses what it cannot read', async () => {
  const { send } = await source('scorer', 'Sam');
  for (const event of [
    { type: 'ball', runs: -1 },
    { type: 'ball', runs: 1.5 },
    { type: 'ball', runs: 1, extra: 'magic' },
    { type: 'nope' },
    { type: 'set', runs: 10, wickets: 11, balls: 6 },
    { type: 'set', runs: 10, wickets: 1, balls: 6, batters: [{ name: '', runs: 1, balls: 1 }] },
  ]) {
    expect((await send(event as InningsEvent)).status, JSON.stringify(event)).toBe(400);
  }
  expect((await send({ type: 'ball', runs: 1 }, { team: 'Golds' })).status).toBe(422);
  expect((await send({ type: 'ball', runs: 1 }, {}, 99)).status).toBe(404);
  expect(await store.history(1)).toEqual([]);
});

test('two different sources reach the same match', async () => {
  const reader = await source('reader', 'Twitch');
  const scorer = await source('scorer', 'Sam');
  await reader.send(set(30, 1, 24));
  const { match } = await scorer.send({ type: 'ball', runs: 4 });
  expect(match.innings[0]).toMatchObject({ runs: 34, wickets: 1, balls: 25 });
  expect((await store.history(1)).map((entry) => entry.madeBy)).toEqual(['Sam', 'Twitch']);
});

describe('a person beats a reader', () => {
  test('readings stop until the match is handed back', async () => {
    const reader = await source('reader', 'Twitch');
    const scorer = await source('scorer', 'Sam');
    await scorer.send(set(20, 0, 12, { correction: true }));
    expect(await reader.send(set(25, 1, 13))).toMatchObject({ status: 409 });
    await store.setController(1, null);
    expect((await reader.send(set(25, 1, 13))).match.innings[0]).toMatchObject({ runs: 25 });
  });

  test('one scorer at a time, and another can take over', async () => {
    const sam = await source('scorer', 'Sam');
    const ali = await source('scorer', 'Ali');
    await sam.send({ type: 'ball', runs: 1 });
    expect((await ali.send({ type: 'ball', runs: 1 })).status).toBe(409);
    expect((await ali.send({ type: 'ball', runs: 1 }, { takeOver: true })).status).toBe(200);
    expect((await sam.send({ type: 'ball', runs: 1 })).status).toBe(409);
  });
});

describe('readings', () => {
  test('impossible ones are refused', async () => {
    const { send } = await source('reader', 'Twitch');
    await send(set(50, 3, 29));
    // The mistakes seen while testing: 50 read as 90, and a score going backwards.
    expect((await send(set(90, 3, 30))).status).toBe(422);
    expect((await send(set(49, 3, 30))).status).toBe(422);
    expect((await send(set(51, 3, 28))).status).toBe(422);
    expect((await send(set(54, 3, 30))).status).toBe(200);
  });

  test('the same score again only counts as checked', async () => {
    const { send } = await source('reader', 'Twitch');
    await send(set(50, 3, 29));
    DB.exec("UPDATE matches SET view = json_set(view, '$.updatedAt', '2026-01-01T00:00:00Z')");
    expect((await send(set(50, 3, 29))).match.secondsSinceUpdate).toBe(0);
    expect(await store.history(1)).toHaveLength(1);
    expect((await store.match(1))?.secondsSinceUpdate).toBeLessThan(5);
  });

  test('the second innings starting ends the first', async () => {
    const { send } = await source('reader', 'Twitch');
    await send(set(95, 9, 55));
    const { match } = await send(set(4, 0, 1), { innings: 2, team: 'Blues' });
    expect(match).toMatchObject({ status: 'live', target: 96 });
    expect(match.innings[0]).toMatchObject({ wickets: 10, end: 'all-out' });
    expect((await send(set(97, 9, 56), { innings: 1 })).status).toBe(422);
  });

  test('the second innings may first be seen well after it started, by who is batting', async () => {
    const { send } = await source('reader', 'Stream');
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T10:00:00Z') });
    await send(set(125, 5, 93));
    // Nobody bowls 27 balls in no time.
    expect((await send(set(22, 3, 27), { innings: 2, team: 'Blues' })).status).toBe(422);
    vi.setSystemTime(new Date('2026-12-29T10:15:00Z'));
    expect((await send(set(22, 3, 27), { innings: 2, team: undefined })).status).toBe(422);
    // This could still be the first innings, whatever the name says.
    expect((await send(set(128, 5, 95), { innings: 2, team: 'Blues' })).status).toBe(422);
    const { match } = await send(set(22, 3, 27), { innings: 2, team: 'Blues' });
    expect(match.innings.map(({ team, runs }) => [team, runs])).toEqual([
      ['Reds', 125],
      ['Blues', 22],
    ]);
    // Reds went on after 125, so there is nothing to chase yet, and later no result.
    expect(match.innings[0]).toMatchObject({ wickets: 5, end: 'not-seen' });
    expect(match).toMatchObject({ target: null, chase: null });
    await send(set(80, 9, 99), { innings: 2, team: 'Blues' });
    const ended = await send({ type: 'end' }, { innings: 2, team: 'Blues' });
    expect(ended.match).toMatchObject({ status: 'finished', result: null });

    // A person who knows the final score settles it.
    const person = await source('scorer', 'Sam');
    const fixed = await person.send(set(161, 9, 120), { innings: 1 });
    expect(fixed.match.result).toMatchObject({ team: 'Reds', byRuns: 81 });
  });

  test('a misread start of the second innings does not end the first', async () => {
    const { send } = await source('reader', 'Twitch');
    await send(set(95, 5, 55));
    expect((await send(set(60, 2, 40), { innings: 2, team: 'Blues' })).status).toBe(422);
    expect((await store.match(1))?.innings).toHaveLength(1);
  });
});

test('a typed in scorecard has to agree with the score', async () => {
  const { send } = await source('scorer', 'Sam');
  const batter = (name: string, runs: number, out: boolean) => ({
    name,
    runs,
    balls: 10,
    fours: null,
    sixes: null,
    out,
  });
  const card = (runs: number, out: boolean, balls: number, complete = true) =>
    send({
      type: 'card',
      batting: [batter('A', runs, out), batter('B', 5, false)],
      bowling: [{ name: 'Z', balls, runs: 30, wickets: 1 }],
      complete,
    });
  expect((await card(20, true, 24)).error).toContain('first');
  await send(set(30, 1, 24));
  expect((await card(40, true, 24)).error).toContain('45 runs');
  expect((await card(20, false, 24)).error).toContain('shows 0 out');
  expect((await card(20, true, 12)).error).toContain('2.0 overs');
  expect((await card(20, true, 12, false)).status).toBe(200);
  const { match } = await card(20, true, 24);
  expect(match.innings[0]).toMatchObject({ runs: 30, card: { complete: true, extras: 5 } });
});

test('a run out at the other end is saved that way', async () => {
  const { send } = await source('scorer', 'Sam');
  const runOut = { type: 'ball', runs: 0, wicket: true, howOut: 'run out', batter: 'A' } as const;
  const { match } = await send({ ...runOut, partnerOut: true });
  expect(match.innings[0]?.card?.batting).toMatchObject([{ name: 'A', out: false }]);
});

test('a wicket is saved with its bowler and fielder, on a ball and on a typed in card', async () => {
  const { send } = await source('scorer', 'Sam');
  const caught = { howOut: 'caught', bowler: 'Z', fielder: 'Y' };
  const ball = await send({ type: 'ball', runs: 0, wicket: true, batter: 'A', ...caught });
  expect(ball.match.innings[0]?.card?.batting).toMatchObject([{ name: 'A', ...caught }]);
  const typed = { ...caught, fielder: 'X' };
  const batting = [{ name: 'A', runs: 0, balls: 1, fours: 0, sixes: 0, out: true, ...typed }];
  const card = await send({ type: 'card', batting, bowling: [], complete: false });
  expect(card.match.innings[0]?.card?.batting).toMatchObject([{ name: 'A', ...typed }]);
});

test('the first innings can be corrected during the second', async () => {
  const { send } = await source('scorer', 'Sam');
  await send(set(150, 4, 120));
  await send(set(20, 1, 12), { team: 'Blues' });
  const { match } = await send(set(155, 4, 120, { correction: true }), { innings: 1 });
  expect(match).toMatchObject({ target: 156, innings: [{ runs: 155 }, { runs: 20 }] });
  const undone = await send({ type: 'undo' });
  expect(undone.match).toMatchObject({ target: 151, innings: [{ runs: 150 }, { runs: 20 }] });
});

test('the first innings cannot drop below what the chase has gone past', async () => {
  const { send } = await source('scorer', 'Sam');
  await send(set(150, 4, 120));
  for (const runs of [6, 6, 1]) await send({ type: 'ball', runs }, { team: 'Blues' });
  const first = (runs: number) => send(set(runs, 4, 120, { correction: true }), { innings: 1 });
  const { status, error } = await first(10);
  expect(status).toBe(422);
  expect(error).toBe(
    'Blues were already past 10 when more balls were scored. Undo those balls first, then correct Reds.',
  );
  await send({ type: 'undo' });
  expect((await first(10)).match).toMatchObject({ status: 'finished', result: { team: 'Blues' } });
});

test('undo does not remove a scorecard that was typed in', async () => {
  const { send } = await source('scorer', 'Sam');
  await send({ type: 'ball', runs: 4 });
  const batting = [{ name: 'A', runs: 4, balls: 1, fours: 1, sixes: 0, out: false }];
  const typed = await send({ type: 'card', batting, bowling: [], complete: false });
  expect(typed.match.canUndo).toBe(false);
  const { status, error } = await send({ type: 'undo' });
  expect(status).toBe(422);
  expect(error).toContain('scorecard');
  const ball = await send({ type: 'ball', runs: 1 });
  expect(ball.match.canUndo).toBe(true);
  const { match } = await send({ type: 'undo' });
  expect(match.innings[0]).toMatchObject({ runs: 4, card: { batting: [{ name: 'A' }] } });
});

describe('a typed in scorecard with gaps', () => {
  const batter = (more = {}) => ({
    name: 'A',
    runs: 20,
    balls: 10,
    fours: null,
    sixes: null,
    out: true,
    ...more,
  });
  const bowler = (more = {}) => ({ name: 'Z', balls: 24, runs: 30, wickets: 1, ...more });
  const card = async (bat: object, bowl: object, complete = false) => {
    const { send } = await source('scorer', `S${requests}`);
    await send(set(30, 1, 24), { takeOver: true });
    return send({
      type: 'card',
      batting: [batter(bat)],
      bowling: [bowler(bowl)],
      complete,
    } as InningsEvent);
  };

  test('what was left empty is kept as unknown', async () => {
    const { status, match } = await card(
      { runs: null, balls: null },
      { runs: null, wickets: null },
    );
    expect(status).toBe(200);
    expect(match.innings[0]?.card).toMatchObject({
      batting: [{ runs: null, balls: null, out: true }],
      bowling: [{ balls: 24, runs: null, wickets: null }],
      complete: false,
      extras: null,
    });
  });

  test('it cannot be called complete, and the message says what to do', async () => {
    for (const [bat, bowl, missing] of [
      [{ runs: null }, {}, 'A has no runs'],
      [{ balls: null }, {}, 'A has no balls'],
      [{}, { runs: null }, 'Z has no runs'],
      [{}, { wickets: null }, 'Z has no wickets'],
      [{}, { balls: null }, 'Z has no overs'],
    ] as const) {
      const { status, error } = await card(bat, bowl, true);
      expect(status).toBe(422);
      expect(error).toContain(missing);
      expect(error).toContain('untick “Every batter and bowler is here”');
    }
  });

  test('bowling figures cannot be more than the score', async () => {
    expect((await card({}, { wickets: 2 })).error).toContain('2 wickets');
    expect((await card({}, { runs: 31 })).error).toContain('31 runs');
    expect((await card({}, { balls: 30 })).error).toContain('5.0 overs');
    expect((await card({}, { balls: 25 })).status).toBe(200);
  });

  test('a left out field is still refused', async () => {
    expect((await card({ runs: undefined }, {})).status).toBe(400);
  });
});

test('a wicket has to be possible on that ball', async () => {
  const { send } = await source('scorer', 'Sam');
  const out = (howOut?: string, more = {}): InningsEvent => ({
    type: 'ball',
    runs: 0,
    wicket: true,
    howOut,
    ...more,
  });
  expect((await send(out('caught', { extra: 'wide' }))).error).toContain('caught on a wide');
  expect((await send(out('bowled', { extra: 'no-ball' }))).error).toContain('no-ball');
  await send({ type: 'ball', runs: 0, extra: 'no-ball' });
  await send({ type: 'ball', runs: 0, extra: 'wide' });
  expect((await send(out('bowled'))).error).toContain('free hit');
  expect((await send(out())).error).toContain('free hit');
  expect((await send(out('caught behind'))).error).toContain('free hit');
  expect((await send(out('run out'))).match.innings[0]).toMatchObject({ wickets: 1, balls: 1 });
  expect((await send(out('bowled'))).match.innings[0]).toMatchObject({ wickets: 2, balls: 2 });
  expect((await send(out('stumped', { extra: 'wide' }))).status).toBe(200);
  expect((await send(out())).status).toBe(200);
});

describe('taking over', () => {
  const level = async () => {
    const sam = await source('scorer', 'Sam');
    await sam.send(set(150, 4, 120));
    await sam.send(set(150, 6, 120), { team: 'Blues' });
    return sam;
  };
  const decide = (change: Change) =>
    store.change(1, { sourceId: null, name: 'Admin' }, () => [change]);

  test('changes who scores and nothing else', async () => {
    const sam = await source('scorer', 'Sam');
    const ali = await source('scorer', 'Ali');
    await sam.send({ type: 'ball', runs: 1 });
    await sam.send({ type: 'ball', runs: 4 });
    const before = await store.match(1);
    expect((await ali.send({ type: 'take-over' })).status).toBe(409);
    const { status } = await ali.send({ type: 'take-over' }, { takeOver: true });
    expect(status).toBe(200);
    expect(await store.scoredBy(1)).toMatchObject({ name: 'Ali' });
    expect(await store.history(1)).toHaveLength(2);
    expect((await store.match(1))?.updatedAt).toBe(before?.updatedAt);
    // The first undo takes back a ball, not the take over.
    expect((await ali.send({ type: 'undo' })).match.innings[0]).toMatchObject({ runs: 1 });
  });

  test('works before the first ball', async () => {
    const ali = await source('scorer', 'Ali');
    await ali.send({ type: 'take-over' }, { takeOver: true });
    expect(await store.scoredBy(1)).toMatchObject({ name: 'Ali' });
    expect((await store.match(1))?.status).toBe('upcoming');
  });

  test('a reader cannot', async () => {
    const reader = await source('reader', 'Stream');
    expect((await reader.send({ type: 'take-over' }, { takeOver: true })).status).toBe(409);
  });

  test('a super over that was decided keeps its winner', async () => {
    const sam = await level();
    await decide({ type: 'super-over', winner: 'b' });
    const ali = await source('scorer', 'Ali');
    for (const event of [
      { type: 'take-over' },
      { type: 'undo' },
      set(150, 6, 120),
    ] as ScoreUpdate['event'][]) {
      expect((await ali.send(event, { takeOver: true, team: 'Blues' })).status).toBe(409);
      expect((await sam.send(event, { team: 'Blues' })).status).toBe(409);
    }
    expect((await store.match(1))?.result).toMatchObject({ team: 'Blues', bySuperOver: true });
  });

  test('a no result is for the admin to change', async () => {
    const sam = await source('scorer', 'Sam');
    await sam.send({ type: 'ball', runs: 1 });
    await decide({ type: 'no-result', value: true });
    expect((await sam.send({ type: 'undo' })).error).toContain('admin');
  });
});

test('undo does not remove an innings that was typed in', async () => {
  const { send } = await source('scorer', 'Sam');
  const innings = [
    { team: 'a' as const, events: [set(150, 4, 120)] },
    { team: 'b' as const, events: [set(140, 6, 120)] },
  ];
  await store.change(1, { sourceId: null, name: 'Admin' }, () => [{ type: 'result', innings }]);
  expect((await send({ type: 'undo' })).error).toContain('typed in');
  expect((await store.match(1))?.innings).toHaveLength(2);
  // A correction on top of it can be taken back.
  await send(set(145, 6, 120, { correction: true }), { team: 'Blues' });
  const { match } = await send({ type: 'undo' });
  expect(match.innings[1]).toMatchObject({ runs: 140 });
});

test('a confirmed result is closed', async () => {
  const { send } = await source('scorer', 'Sam');
  await send({ type: 'ball', runs: 1 });
  const admin = { sourceId: null, name: 'Admin' };
  await store.change(1, admin, () => [{ type: 'confirm', value: true }]);
  expect((await send({ type: 'ball', runs: 1 })).status).toBe(409);
});

test('a new score goes to the match and to the list, a refused one to nobody', async () => {
  const { send } = await source('reader', 'Twitch');
  await send(set(12, 0, 6));
  await send(set(5, 0, 6));
  expect(context.sent.map(({ room }) => room)).toEqual(['match-1', 'all']);
});

test('joining a live room', async () => {
  const join = (path: string, headers = {}) => app.request(path, { headers }, { DB }, context);
  const socket = { Upgrade: 'websocket' };
  expect(await (await join('/api/live?match=1', socket)).text()).toBe('joined match-1');
  expect(await (await join('/api/live', socket)).text()).toBe('joined all');
  expect((await join('/api/live?match=99', socket)).status).toBe(404);
  expect((await join('/api/live')).status).toBe(426);
});

test('the game sometimes counts a boundary as 7, 8 or 9, and the score follows it', async () => {
  const { send } = await source('scorer', 'Sam');
  const { match } = await send({ type: 'ball', runs: 9, batter: 'A', bowler: 'Z' });
  expect(match.innings[0]).toMatchObject({ runs: 9, balls: 1, card: { batting: [{ runs: 9 }] } });
  expect((await send({ type: 'ball', runs: 10 })).status).toBe(400);
  const reader = await source('reader', 'Stream');
  await store.setController(1, null);
  expect((await reader.send(set(18, 0, 2))).status).toBe(200);
});
