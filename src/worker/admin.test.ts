import { beforeEach, describe, expect, test } from 'vitest';
import type { MatchResponse, StatsResponse, TablesResponse } from '../shared/api';
import { detailRows } from '../shared/text';
import type {
  AdminMatch,
  AdminOverview,
  LeftOutResponse,
  ScoringResponse,
  SourceView,
} from '../shared/updates';
import { createApp } from './app';
import { testContext, testDatabase } from './testing';

const app = createApp();
const password = 'a long test password';
let cookie: string;
let env: object;
let allowed: boolean;

async function call<T = { error?: string }>(
  method: string,
  path: string,
  body?: unknown,
  headers = {},
) {
  const response = await app.request(
    path,
    {
      method,
      headers: { Cookie: cookie, ...headers },
      body: body ? JSON.stringify(body) : undefined,
    },
    env,
    testContext(),
  );
  return { response, status: response.status, body: (await response.json()) as T };
}
const fixture = {
  group: 'A',
  stage: 'group',
  teamA: 1,
  teamB: 2,
  overs: 20,
  startsAt: null,
  streamA: '',
  streamB: '',
};
const act = (action: object) => call('POST', '/api/admin/matches/1/actions', action);
const total = (team: string, runs: number, wickets: number, balls: number) => ({
  team,
  runs,
  wickets,
  balls,
});

beforeEach(async () => {
  cookie = '';
  allowed = true;
  env = {
    DB: testDatabase(),
    ADMIN_PASSWORD: password,
    ATTEMPTS: { limit: async () => ({ success: allowed }) },
  };
  const { response } = await call('POST', '/api/admin/login', { password });
  cookie = response.headers.get('Set-Cookie')?.split(';')[0] ?? '';
  await call('POST', '/api/admin/teams', { name: 'Reds', group: 'A', squad: ['Ann One'] });
  await call('POST', '/api/admin/teams', { name: 'Blues', group: 'A', squad: [] });
  await call('POST', '/api/admin/matches', fixture);
});

describe('signing in', () => {
  test('every admin address needs it', async () => {
    cookie = '';
    for (const [method, path] of [
      ['GET', '/api/admin'],
      ['GET', '/api/admin/left-out'],
      ['POST', '/api/admin/teams'],
      ['PUT', '/api/admin/teams/1'],
      ['DELETE', '/api/admin/teams/1'],
      ['POST', '/api/admin/matches'],
      ['GET', '/api/admin/matches/1'],
      ['PUT', '/api/admin/matches/1'],
      ['DELETE', '/api/admin/matches/1'],
      ['POST', '/api/admin/matches/1/actions'],
      ['POST', '/api/admin/sources'],
      ['PUT', '/api/admin/sources/1'],
      ['GET', '/api/scoring/1'],
      ['POST', '/api/matches/1/scores'],
    ] as const) {
      const body = method === 'GET' ? undefined : {};
      expect((await call(method, path, body)).status, `${method} ${path}`).toBe(401);
    }
  });

  test('wrong, forged and out of date', async () => {
    const login = (value: unknown) => call('POST', '/api/admin/login', { password: value });
    expect((await login('nope')).status).toBe(401);
    expect((await login(undefined)).status).toBe(401);
    allowed = false;
    expect((await login(password)).status).toBe(429);
    const real = cookie;
    cookie = real.replace(/=\d/, '=9');
    expect((await call('GET', '/api/admin')).status).toBe(401);
    cookie = real;
    expect((await call('GET', '/api/admin')).status).toBe(200);
    env = { ...env, ADMIN_PASSWORD: 'another long password' };
    expect((await call('GET', '/api/admin')).status).toBe(401);
    env = { ...env, ADMIN_PASSWORD: undefined };
    expect((await login('undefined')).status).toBe(503);
  });

  test('the cookie is out of reach of scripts and other sites', async () => {
    const { response } = await call('POST', '/api/admin/login', { password });
    const set = response.headers.get('Set-Cookie') ?? '';
    for (const part of ['__Host-admin=', 'HttpOnly', 'Secure', 'SameSite=Strict']) {
      expect(set).toContain(part);
    }
    expect(set).not.toContain(password);
  });
});

test('teams and fixtures', async () => {
  const team = { name: 'Reds', group: 'A', squad: [] };
  expect(await call('POST', '/api/admin/teams', team)).toMatchObject({
    status: 409,
    body: { error: 'That name is already taken.' },
  });
  expect((await call('DELETE', '/api/admin/teams/1')).status).toBe(400);
  const twice = { ...team, name: 'Golds', squad: ['Rohit Sharma', 'R. Sharma'] };
  expect((await call('POST', '/api/admin/teams', twice)).body.error).toContain('R. Sharma');
  const save = (more: object) => call('PUT', '/api/admin/matches/1', { ...fixture, ...more });
  expect((await save({ streamA: 'javascript:alert(1)' })).status).toBe(400);
  expect((await save({ teamB: 1 })).status).toBe(400);
  expect((await save({ teamB: 99 })).status).toBe(400);
  expect((await save({ streamA: 'https://www.twitch.tv/reds' })).status).toBe(200);
  const { body } = await call<MatchResponse>('GET', '/api/matches/1');
  expect(body.match.streams).toEqual({ Reds: 'https://www.twitch.tv/reds' });
  await act({ type: 'result', innings: [total('Reds', 150, 4, 120), total('Blues', 90, 10, 80)] });
  expect((await save({ teamA: 2, teamB: 1 })).body.error).toContain('cannot change');
  expect((await call('DELETE', '/api/admin/matches/1')).status).toBe(200);
  expect((await call('GET', '/api/matches/1')).status).toBe(404);
});

test('saving a team that does not exist says so', async () => {
  const team = { name: 'Golds', group: 'A', squad: [] };
  expect(await call('PUT', '/api/admin/teams/99', team)).toMatchObject({
    status: 404,
    body: { error: 'Team not found' },
  });
});

test('deleting or releasing what does not exist says so', async () => {
  for (const [method, path, body] of [
    ['DELETE', '/api/admin/teams/99', undefined],
    ['DELETE', '/api/admin/matches/99', undefined],
    ['POST', '/api/admin/matches/99/actions', { type: 'release' }],
  ] as const) {
    expect((await call(method, path, body)).status, `${method} ${path}`).toBe(404);
  }
});

describe('a match and its teams stay in one group', () => {
  const played = [total('Reds', 150, 4, 120), total('Blues', 90, 10, 80)];
  const groups = async () => {
    const { status, body } = await call<TablesResponse>('GET', '/api/tables');
    expect(status).toBe(200);
    return body.tables.map(({ group, standings }) => [group, standings.map(({ team }) => team)]);
  };
  const move = (group: string) =>
    call('PUT', '/api/admin/teams/1', { name: 'Reds', group, squad: [] });

  test('a team with group matches cannot move, but can still be edited', async () => {
    for (const result of [false, true]) {
      if (result) await act({ type: 'result', innings: played });
      const { status, body } = await move('B');
      expect(status).toBe(422);
      expect(body.error).toBe(
        'Reds have a match in Group A, so they cannot move to Group B. To move them, delete their group matches first.',
      );
      expect(await groups()).toEqual([['A', result ? ['Reds', 'Blues'] : ['Blues', 'Reds']]]);
    }
    expect((await move('A')).status).toBe(200);
    const renamed = { name: 'Crimsons', group: 'A', squad: ['Ann One'] };
    expect((await call('PUT', '/api/admin/teams/1', renamed)).status).toBe(200);
  });

  test('a stray match from before these checks is not named as included', async () => {
    await act({ type: 'result', innings: played });
    const waiting = async () =>
      (await call<TablesResponse>('GET', '/api/tables')).body.unconfirmed.map(({ id }) => id);
    expect(await waiting()).toEqual(['1']);
    const { DB } = env as { DB: ReturnType<typeof testDatabase> };
    const leftOut = async () =>
      (await call<LeftOutResponse>('GET', '/api/admin/left-out')).body.matches;
    expect(await leftOut()).toEqual([]);
    DB.exec("UPDATE teams SET group_name = 'B' WHERE id = 1");
    expect(await waiting()).toEqual([]);
    expect(await leftOut()).toEqual(['1']);
    await call('PUT', '/api/admin/teams/1', { name: 'Crimsons', group: 'A', squad: [] });
    expect(await leftOut()).toEqual([]);
    expect(await waiting()).toEqual(['1']);
  });

  test('later stages do not hold a team in its group', async () => {
    const later = { ...fixture, stage: 'super-8', group: '1' };
    expect((await call('PUT', '/api/admin/matches/1', later)).status).toBe(200);
    expect((await move('B')).status).toBe(200);
  });

  test('a group match needs two teams of that group', async () => {
    await call('POST', '/api/admin/teams', { name: 'Golds', group: 'B', squad: [] });
    const apart = { ...fixture, teamB: 3 };
    const error = 'Reds are in Group A and Golds are in Group B, so this cannot be a group match.';
    expect(await call('POST', '/api/admin/matches', apart)).toMatchObject({
      status: 422,
      body: { error },
    });
    expect((await call('PUT', '/api/admin/matches/1', apart)).body.error).toBe(error);
    const wrong = { ...fixture, group: 'B' };
    expect((await call('POST', '/api/admin/matches', wrong)).body.error).toBe(
      'Reds and Blues are in Group A, not Group B.',
    );
    const later = { ...apart, stage: 'super-8', group: '1' };
    expect((await call('POST', '/api/admin/matches', later)).status).toBe(200);
  });
});

describe('entering a finished match', () => {
  test('either side can bat first, and the table follows at once', async () => {
    const innings = [total('Blues', 142, 7, 120), total('Reds', 143, 7, 105)];
    expect((await act({ type: 'result', innings })).status).toBe(200);
    const { body } = await call<MatchResponse>('GET', '/api/matches/1');
    expect(body.match).toMatchObject({
      status: 'finished',
      enteredAfter: true,
      confirmed: false,
      result: { team: 'Reds', byWickets: 3 },
    });
    const waiting = [{ id: '1', teams: body.match.teams }];
    const table = async () => {
      const { tables, unconfirmed } = (await call<TablesResponse>('GET', '/api/tables')).body;
      return { points: tables[0]?.standings[0]?.points, unconfirmed };
    };
    const stats = async () => {
      const { stats: found, unconfirmed } = (await call<StatsResponse>('GET', '/api/stats')).body;
      return { matches: found.matches, unconfirmed };
    };
    expect(await table()).toEqual({ points: 2, unconfirmed: waiting });
    // Nobody has named a player, so the stats include nothing from this match.
    expect(await stats()).toEqual({ matches: 1, unconfirmed: [] });
    const batting = [{ name: 'A. Opener', runs: 30, balls: 20, fours: 4, sixes: 1, out: true }];
    const card = { type: 'card', batting, bowling: [], complete: false };
    const update = { requestId: 'first card', innings: 1, team: 'Blues', event: card };
    expect((await call('POST', '/api/matches/1/scores', update)).status).toBe(200);
    expect(await stats()).toEqual({ matches: 1, unconfirmed: waiting });
    await act({ type: 'confirm', value: true });
    expect(await table()).toEqual({ points: 2, unconfirmed: [] });
    expect(await stats()).toEqual({ matches: 1, unconfirmed: [] });
    // A correction takes the points away again.
    await act({ type: 'confirm', value: false });
    const corrected = [total('Blues', 142, 7, 120), total('Reds', 100, 10, 105)];
    await act({ type: 'result', innings: corrected });
    const after = (await call<TablesResponse>('GET', '/api/tables')).body.tables[0]?.standings;
    expect(after?.[0]).toMatchObject({ team: 'Blues', points: 2 });
    expect(after?.find(({ team }) => team === 'Reds')).toMatchObject({ points: 0 });
  });

  test('bowling figures without overs are kept as unknown', async () => {
    const innings = [total('Blues', 142, 7, 120), total('Reds', 143, 7, 105)];
    await act({ type: 'result', innings });
    const send = (balls: unknown, complete: boolean) => {
      const bowling = [{ name: 'Z. Quick', balls, runs: 25, wickets: 3 }];
      const batting = Array.from({ length: 7 }, (_, i) => ({
        name: `Batter ${i}`,
        runs: 1,
        balls: 1,
        out: true,
      }));
      const event = { type: 'card', batting, bowling, complete };
      const update = { requestId: crypto.randomUUID(), innings: 1, event };
      return call('POST', '/api/matches/1/scores', update);
    };
    expect(await send(null, true)).toMatchObject({
      status: 422,
      body: { error: expect.stringContaining('Z. Quick has no overs.') },
    });
    expect((await send('', false)).status).toBe(400);
    expect((await send(null, false)).status).toBe(200);
    const { body } = await call<StatsResponse>('GET', '/api/stats');
    expect(body.stats.bowling).toMatchObject([
      { player: 'Z. Quick', team: 'Reds', balls: null, economy: null, wickets: 3, runs: 25 },
    ]);
    // A score bar always shows the overs, so a reading without them is wrong.
    const event = {
      type: 'set',
      runs: 142,
      wickets: 7,
      balls: 120,
      bowler: { name: 'Z. Quick', balls: null, runs: 25, wickets: 3 },
    };
    const reading = { requestId: 'reading', innings: 1, event };
    expect((await call('POST', '/api/matches/1/scores', reading)).status).toBe(400);
  });

  test('numbers that cannot be a finished match are refused', async () => {
    const early = [total('Blues', 142, 7, 105), total('Reds', 143, 7, 105)];
    expect((await act({ type: 'result', innings: early })).status).toBe(422);
    const short = [total('Blues', 142, 7, 120), total('Reds', 100, 7, 105)];
    expect((await act({ type: 'result', innings: short })).status).toBe(422);
    const same = [total('Blues', 142, 7, 120), total('Blues', 100, 10, 105)];
    expect((await act({ type: 'result', innings: same })).status).toBe(422);
    expect((await act({ type: 'confirm', value: true })).status).toBe(422);
  });

  test('level scores wait for the super over', async () => {
    const innings = [total('Blues', 142, 7, 120), total('Reds', 142, 7, 120)];
    await act({ type: 'result', innings });
    expect((await act({ type: 'confirm', value: true })).status).toBe(422);
    const result = async () =>
      (await call<MatchResponse>('GET', '/api/matches/1')).body.match.result?.team;
    expect((await act({ type: 'super-over', winner: 'Blues' })).status).toBe(200);
    expect(await result()).toBe('Blues');
    // The wrong side was tapped.
    expect((await act({ type: 'super-over', winner: null })).status).toBe(200);
    expect(await result()).toBeUndefined();
    await act({ type: 'super-over', winner: 'Blues' });
    // A scorecard does not change the score, so the winner stays.
    const card = { type: 'card', batting: [], bowling: [], complete: false };
    const update = { requestId: 'card', innings: 1, team: 'Blues', event: card };
    expect((await call('POST', '/api/matches/1/scores', update)).status).toBe(200);
    expect(await result()).toBe('Blues');
    // New scores need a new super over.
    await act({ type: 'result', innings });
    expect(await result()).toBeUndefined();
    expect((await act({ type: 'super-over', winner: 'Reds' })).status).toBe(200);
    expect((await act({ type: 'confirm', value: true })).status).toBe(200);
  });
});

test('asking to score, being let in, and being switched off', async () => {
  const admin = cookie;
  cookie = '';
  type Asked = { source: SourceView; token: string };
  const { body: asked } = await call<Asked>('POST', '/api/scorers', { name: 'Sam' });
  const link = { Authorization: `Bearer ${asked.token}` };
  const me = async () => (await call<SourceView>('GET', '/api/me', undefined, link)).body.status;
  const tap = () => {
    const update = {
      requestId: crypto.randomUUID(),
      team: 'Reds',
      event: { type: 'ball', runs: 4 },
    };
    return call('POST', '/api/matches/1/scores', update, link);
  };
  expect(await me()).toBe('requested');
  expect((await tap()).status).toBe(401);

  cookie = admin;
  const overview = await call<AdminOverview>('GET', '/api/admin');
  expect(overview.body.sources).toEqual([asked.source]);
  expect(JSON.stringify(overview.body)).not.toContain(asked.token);
  const { code } = asked.source;
  await call('PUT', `/api/admin/sources/${asked.source.id}`, { status: 'active', code });
  cookie = '';
  expect(await me()).toBe('active');
  expect((await tap()).status).toBe(200);
  const scoring = await call<ScoringResponse>('GET', '/api/scoring/1', undefined, link);
  expect(scoring.body).toMatchObject({
    scoredBy: { name: 'Sam', you: true },
    squads: [['Ann One'], []],
  });

  cookie = admin;
  await call('PUT', `/api/admin/sources/${asked.source.id}`, { status: 'off', code });
  // Someone who was approved stays in the list, so they can be switched on again.
  const { body: after } = await call<AdminOverview>('GET', '/api/admin');
  expect(after.sources).toMatchObject([{ code, status: 'off' }]);
  expect((await call<AdminMatch>('GET', '/api/admin/matches/1')).body.scoredBy).toBeNull();
  cookie = '';
  expect((await tap()).status).toBe(401);
});

test('asking to score takes an SPL username, never an email address', async () => {
  cookie = '';
  const ask = (name?: string) => call('POST', '/api/scorers', { name });
  expect((await ask()).body.error).toBe('SPL username is missing.');
  expect(await ask('sam@example.com')).toMatchObject({
    status: 400,
    body: { error: 'That is an email address. Enter an SPL username instead.' },
  });
  expect((await ask('sam @example.com')).status).toBe(400);
  expect((await ask('sam@example .com')).status).toBe(400);
  for (const name of ['@sam_99', '@sam.99']) expect((await ask(name)).status).toBe(200);
});

test('the admin cannot add a scorer by email address either', async () => {
  const add = (name: string) => call('POST', '/api/admin/sources', { kind: 'scorer', name });
  expect((await add('sam@example.com')).body.error).toContain('That is an email address');
  expect((await add('sam')).status).toBe(200);
});

test('requests with the same name have different codes, for the person and for the admin', async () => {
  const admin = cookie;
  cookie = '';
  type Asked = { source: SourceView; token: string };
  const ask = async () => (await call<Asked>('POST', '/api/scorers', { name: 'Sam' })).body;
  const [one, two] = [await ask(), await ask()];
  expect(one.source.code).toMatch(/^[0-9A-F]{4}$/);
  expect(one.source.code).not.toBe(two.source.code);
  const link = { Authorization: `Bearer ${one.token}` };
  expect((await call<SourceView>('GET', '/api/me', undefined, link)).body).toEqual(one.source);
  cookie = admin;
  const { sources } = (await call<AdminOverview>('GET', '/api/admin')).body;
  expect(sources).toEqual([two.source, one.source]);
});

test('a declined request is gone, so it cannot be switched on later', async () => {
  type Asked = { source: SourceView; token: string };
  const { body } = await call<Asked>('POST', '/api/scorers', { name: 'Sam' });
  const { id, code } = body.source;
  const set = (status: string) => call('PUT', `/api/admin/sources/${id}`, { status, code });
  expect((await set('off')).status).toBe(200);
  expect((await call<AdminOverview>('GET', '/api/admin')).body.sources).toEqual([]);
  expect((await set('active')).status).toBe(404);
  const link = { Authorization: `Bearer ${body.token}` };
  expect((await call('GET', '/api/me', undefined, link)).status).toBe(401);
  // The next request can get the same number. An old page must not let that person in.
  const { body: next } = await call<Asked>('POST', '/api/scorers', { name: 'Alex' });
  expect(next.source.id).toBe(id);
  expect((await set('active')).status).toBe(404);
  expect((await set('off')).status).toBe(404);
  const { body: after } = await call<AdminOverview>('GET', '/api/admin');
  expect(after.sources).toMatchObject([{ name: 'Alex', status: 'requested' }]);
});

test("the admin's correction holds until the match is released", async () => {
  type Added = { token: string };
  const { body } = await call<Added>('POST', '/api/admin/sources', {
    kind: 'reader',
    name: 'Twitch',
  });
  const send = (runs: number, headers: object) => {
    const event = { type: 'set', runs, wickets: 0, balls: 6, correction: true };
    const update = { requestId: crypto.randomUUID(), team: 'Reds', event };
    return call('POST', '/api/matches/1/scores', update, headers);
  };
  const reader = { Authorization: `Bearer ${body.token}` };
  expect((await send(9, reader)).status).toBe(200);
  expect((await send(8, {})).status).toBe(200);
  expect((await send(9, reader)).status).toBe(409);
  await act({ type: 'release' });
  expect((await send(9, reader)).status).toBe(200);
  const { body: match } = await call<AdminMatch>('GET', '/api/admin/matches/1');
  expect(match.history.map((entry) => entry.madeBy)).toEqual(['Twitch', 'Admin', 'Twitch']);
});

test('an admin with a scorer link in the same browser still counts as the admin', async () => {
  const added = await call<{ token: string }>('POST', '/api/admin/sources', {
    kind: 'scorer',
    name: 'Sam',
  });
  const link = { Authorization: `Bearer ${added.body.token}` };
  await act({
    type: 'result',
    innings: [total('Blues', 142, 7, 120), total('Reds', 142, 7, 120)],
  });
  await act({ type: 'super-over', winner: 'Blues' });
  const event = { type: 'set', runs: 141, wickets: 7, balls: 120, correction: true };
  const fix = () =>
    call('POST', '/api/matches/1/scores', { requestId: crypto.randomUUID(), event }, link);
  const isAdmin = async () =>
    (await call<ScoringResponse>('GET', '/api/scoring/1', undefined, link)).body.admin;
  const name = async () => (await call<SourceView>('GET', '/api/me', undefined, link)).body.name;
  const admin = cookie;
  cookie = '';
  expect(await name()).toBe('Sam');
  expect(await isAdmin()).toBe(false);
  expect((await fix()).status).toBe(409);
  cookie = admin;
  // The name that the score is saved under.
  expect(await name()).toBe('Admin');
  expect(await isAdmin()).toBe(true);
  expect((await fix()).status).toBe(200);
});

describe('match details', () => {
  const details = { type: 'details', ground: 'Test Oval', toss: null, playerOfMatch: 'A. One' };
  const view = async () => (await call<MatchResponse>('GET', '/api/matches/1')).body.match;

  test('are shown without touching the score, also once the result is confirmed', async () => {
    await act({
      type: 'result',
      innings: [total('Blues', 120, 5, 120), total('Reds', 90, 10, 100)],
    });
    await act({ type: 'confirm', value: true });
    const before = await view();
    const toss = { winner: 'Reds', chose: 'bowl' };
    expect((await act({ ...details, toss })).status).toBe(200);
    const after = await view();
    expect(after.details).toEqual({ ground: 'Test Oval', toss, playerOfMatch: 'Ann One' });
    expect(after).toMatchObject({ confirmed: true, updatedAt: before.updatedAt });
    expect(detailRows(after)).toEqual([
      ['Ground', 'Test Oval'],
      ['Toss', 'Reds, chose to bowl first'],
      ['Tournament', 'SPL T20 World Cup, Group A'],
      ['Player of the match', 'Ann One'],
      ['Overs', '20 a side'],
      ['Points', 'Blues 2, Reds 0'],
    ]);
  });

  test('a toss that does not fit who batted first is refused', async () => {
    await act({
      type: 'result',
      innings: [total('Blues', 120, 5, 120), total('Reds', 90, 10, 100)],
    });
    const wrong = await act({ ...details, toss: { winner: 'Reds', chose: 'bat' } });
    expect(wrong.body.error).toContain('Blues batted first');
    expect((await act({ ...details, toss: { winner: 'Greens', chose: 'bat' } })).status).not.toBe(
      200,
    );
  });

  test('a toss saved before the match is left out once it cannot be right', async () => {
    await act({ ...details, toss: { winner: 'Reds', chose: 'bat' } });
    expect(detailRows(await view())).toContainEqual(['Toss', 'Reds, chose to bat first']);
    await act({
      type: 'result',
      innings: [total('Blues', 120, 5, 120), total('Reds', 90, 10, 100)],
    });
    expect(detailRows(await view()).map(([label]) => label)).not.toContain('Toss');
  });

  test('emptying them all leaves none', async () => {
    await act(details);
    await act({ ...details, ground: null, playerOfMatch: null });
    expect((await view()).details).toBeNull();
  });

  test('do not count as a score, but a toss belongs to its teams', async () => {
    await call('POST', '/api/admin/teams', { name: 'Greens', group: 'A', squad: [] });
    const { body } = await call<AdminOverview>('GET', '/api/admin');
    const idOf = (name: string) => Number(body.teams.find((team) => team.name === name)?.id);
    const swap = () =>
      call<{ error: string }>('PUT', '/api/admin/matches/1', {
        stage: 'group',
        group: 'A',
        teamA: idOf('Reds'),
        teamB: idOf('Greens'),
        overs: 20,
      });
    await act({ ...details, toss: { winner: 'Blues', chose: 'bat' } });
    expect((await swap()).body.error).toContain('Empty them');
    await act({ ...details, playerOfMatch: null });
    expect((await swap()).status).toBe(200);
    expect(await view()).toMatchObject({
      teams: ['Reds', 'Greens'],
      details: { ground: 'Test Oval' },
    });
  });
});
