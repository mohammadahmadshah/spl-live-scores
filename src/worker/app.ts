import { Hono } from 'hono';
import type { MatchesResponse, MatchResponse, TablesResponse } from '../shared/api';
import { finishedMatches } from '../shared/match';
import { standings } from '../shared/standings';
import { shareText } from '../shared/text';
import type { Database } from './db';
import { withPreview } from './preview';
import { createStore } from './store';

export type Bindings = {
  ASSETS: { fetch(url: URL): Promise<Response> };
  DB: Database;
};

const matchId = (text: string) => (/^\d{1,9}$/.test(text) ? Number(text) : -1);

export function createApp() {
  const app = new Hono<{ Bindings: Bindings }>();

  app.get('/api/health', (c) => c.json({ ok: true }));

  app.get('/api/matches', async (c) => {
    const store = createStore(c.env.DB);
    const [sample, matches] = await Promise.all([store.isSample(), store.matches()]);
    return c.json({ sample, matches } satisfies MatchesResponse);
  });

  app.get('/api/matches/:id', async (c) => {
    const store = createStore(c.env.DB);
    const id = matchId(c.req.param('id'));
    const [sample, match] = await Promise.all([store.isSample(), store.match(id)]);
    if (!match) return c.json({ error: 'Match not found' }, 404);
    return c.json({ sample, match } satisfies MatchResponse);
  });

  app.get('/api/tables', async (c) => {
    const store = createStore(c.env.DB);
    const [sample, teams, matches] = await Promise.all([
      store.isSample(),
      store.teams(),
      store.matches(),
    ]);
    const groups = [...new Set(teams.map((team) => team.group))].sort();
    const tables = groups.map((group) => ({
      group,
      standings: standings(
        teams.filter((team) => team.group === group).map((team) => team.name),
        finishedMatches(matches.filter((match) => match.group === group)),
      ),
    }));
    return c.json({ sample, tables } satisfies TablesResponse);
  });

  app.get('/match/:id', async (c) => {
    const page = await c.env.ASSETS.fetch(new URL('/', c.req.url));
    const store = createStore(c.env.DB);
    const id = matchId(c.req.param('id'));
    const [sample, match, html] = await Promise.all([
      store.isSample(),
      store.match(id),
      page.text(),
    ]);
    if (!match) return c.html(html, 404);
    const { origin, pathname } = new URL(c.req.url);
    const share = shareText(match);
    const title = sample ? `Sample: ${share.title}` : share.title;
    return c.html(withPreview(html, { ...share, title, url: origin + pathname }));
  });

  app.notFound((c) => c.json({ error: 'Not found' }, 404));
  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: 'Something went wrong' }, 500);
  });
  return app;
}
