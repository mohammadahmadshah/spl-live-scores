import { expect, test } from 'vitest';
import type { MatchResponse, TablesResponse } from '../shared/api';
import { createApp } from './app';
import { testContext, testDatabase } from './testing';
import { WHOLE_MATCH } from './wholeMatch';

const password = 'a long test password';

test('a whole match, from the first tap to the points table', async () => {
  const app = createApp();
  const env = {
    DB: testDatabase(),
    ADMIN_PASSWORD: password,
    ATTEMPTS: { limit: async () => ({ success: true }) },
  };
  let headers: Record<string, string> = {};
  const call = async <T>(method: string, path: string, body?: object) => {
    const response = await app.request(
      path,
      { method, headers, body: body && JSON.stringify(body) },
      env,
      testContext(),
    );
    const answer = (await response.json()) as T;
    expect(response.status, JSON.stringify(answer)).toBe(200);
    return { response, answer };
  };
  const { response } = await call('POST', '/api/admin/login', { password });
  const cookie = response.headers.get('Set-Cookie')?.split(';')[0] ?? '';

  // Two teams nobody has added players to.
  headers = { Cookie: cookie };
  for (const name of ['Reds', 'Blues']) {
    await call('POST', '/api/admin/teams', { name, group: 'A', squad: [] });
  }
  await call('POST', '/api/admin/matches', {
    stage: 'group',
    group: 'A',
    teamA: 1,
    teamB: 2,
    overs: 20,
    startsAt: null,
    streamA: '',
    streamB: '',
  });
  const {
    answer: { token },
  } = await call<{ token: string }>('POST', '/api/admin/sources', {
    kind: 'scorer',
    name: 'Test',
  });

  headers = { Authorization: `Bearer ${token}` };
  const read = async () => (await call<MatchResponse>('GET', '/api/matches/1')).answer.match;
  let taps = 0;
  const statuses: string[] = [];
  for (const [i, side] of WHOLE_MATCH.entries()) {
    for (const event of side) {
      const update = event.type === 'undo' ? {} : { innings: i + 1, team: ['Blues', 'Reds'][i] };
      await call('POST', '/api/matches/1/scores', { requestId: `tap${taps++}`, ...update, event });
    }
    statuses.push((await read()).status);
  }
  expect(statuses).toEqual(['innings-break', 'finished']);

  headers = { Cookie: cookie };
  await call('POST', '/api/admin/matches/1/actions', { type: 'confirm', value: true });
  const match = await read();
  expect(match.innings).toMatchObject([
    { team: 'Blues', runs: 215, wickets: 4, balls: 120 },
    { team: 'Reds', runs: 206, wickets: 4, balls: 120 },
  ]);
  expect(match.innings.map(({ overs }) => overs.length)).toEqual([20, 20]);
  expect(match.result).toMatchObject({ team: 'Blues', byRuns: 9 });

  const { tables } = (await call<TablesResponse>('GET', '/api/tables')).answer;
  expect(tables[0]?.standings).toMatchObject([
    { team: 'Blues', points: 2 },
    { team: 'Reds', points: 0 },
  ]);
});
