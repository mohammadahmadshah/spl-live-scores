import { beforeAll, expect, test } from 'vitest';
import type { MatchesResponse, MatchResponse, TablesResponse } from '../shared/api';
import { createApp } from './app';
import { withPreview } from './preview';
import { seedSample } from './sample';
import { testDatabase } from './testing';

const app = createApp();
const DB = testDatabase();
const page = '<head><title>SPL Live</title><meta name="description" content="x" /></head>';
const env = { DB, ASSETS: { fetch: async () => new Response(page) } };
beforeAll(() => seedSample(DB));

const get = async <T>(path: string) => {
  const response = await app.request(path, {}, env);
  return { status: response.status, body: (await response.json()) as T };
};

test('health check answers', async () => {
  expect(await get('/api/health')).toEqual({ status: 200, body: { ok: true } });
});

test('unknown paths and matches return JSON, not the web page', async () => {
  expect(await get('/api/nope')).toEqual({ status: 404, body: { error: 'Not found' } });
  expect((await get('/api/matches/999')).status).toBe(404);
  expect((await get('/api/matches/1%20or%201')).status).toBe(404);
});

test('lists all 24 group matches and says they are samples', async () => {
  const { body } = await get<MatchesResponse>('/api/matches');
  expect(body.sample).toBe(true);
  expect(body.matches).toHaveLength(24);
  const statuses = new Set(body.matches.map((match) => match.status));
  expect(statuses).toEqual(new Set(['live', 'innings-break', 'finished', 'upcoming']));
});

test('one match, with the score worked out from its events', async () => {
  const { body: list } = await get<MatchesResponse>('/api/matches');
  const id = list.matches.find((match) => match.teams.includes('USA') && match.chase)?.id;
  const { body } = await get<MatchResponse>(`/api/matches/${id}`);
  const [first, second] = body.match.innings;
  expect(first).toMatchObject({
    team: 'West Indies',
    runs: 164,
    wickets: 6,
    end: 'overs-complete',
  });
  expect(second).toMatchObject({ team: 'USA', runs: 118, wickets: 4, balls: 82 });
  expect(second?.overs).toHaveLength(13);
  expect(body.match.chase).toMatchObject({ runs: 47, balls: 38 });
});

test('a table for each group', async () => {
  const { body } = await get<TablesResponse>('/api/tables');
  expect(body.tables.map((table) => table.group)).toEqual(['A', 'B', 'C', 'D']);
  for (const { standings } of body.tables) expect(standings).toHaveLength(4);
  expect(body.tables[2]?.standings[0]).toMatchObject({ team: 'Afghanistan', points: 2 });
});

test('a shared match link carries the teams and the score', async () => {
  const { body } = await get<MatchesResponse>('/api/matches');
  const id = body.matches.find((match) => match.chase)?.id;
  const html = await (await app.request(`/match/${id}`, {}, env)).text();
  expect(html).toContain('<title>Sample: West Indies 164/6 (20.0), USA 118/4 (13.4)</title>');
  expect(html).toContain('USA need 47 runs from 38 balls');
  expect(html.match(/name="description"/g)).toHaveLength(1);
  expect((await app.request('/match/999', {}, env)).status).toBe(404);
});

test('team names cannot break out of the preview tags', () => {
  const html = withPreview('<title>x</title>', {
    title: '"><script>$&',
    description: 'a & b',
    url: 'https://example.com/match/1',
  });
  expect(html).not.toContain('<script>');
  expect(html).toContain('&quot;&gt;&lt;script&gt;$&amp;');
});
