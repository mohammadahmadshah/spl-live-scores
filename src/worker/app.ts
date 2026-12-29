import { Hono } from 'hono';
import type { MatchesResponse, MatchResponse, TablesResponse } from '../shared/api';
import { finishedMatches, matchView } from '../shared/match';
import { standings } from '../shared/standings';
import { shareText } from '../shared/text';
import { withPreview } from './preview';
import type { MatchStore } from './store';

type Env = { Bindings: { ASSETS: { fetch(url: URL): Promise<Response> } } };

export function createApp(store: MatchStore) {
  const app = new Hono<Env>();
  const { sample } = store;

  app.get('/api/health', (c) => c.json({ ok: true }));

  app.get('/api/matches', async (c) => {
    const matches = (await store.matches()).map((record) => matchView(record));
    return c.json({ sample, matches } satisfies MatchesResponse);
  });

  app.get('/api/matches/:id', async (c) => {
    const record = await store.match(c.req.param('id'));
    if (!record) return c.json({ error: 'Match not found' }, 404);
    return c.json({ sample, match: matchView(record) } satisfies MatchResponse);
  });

  app.get('/api/tables', async (c) => {
    const [teams, records] = await Promise.all([store.teams(), store.matches()]);
    const views = records.map((record) => matchView(record));
    const groups = [...new Set(teams.map((team) => team.group))].sort();
    const tables = groups.map((group) => ({
      group,
      standings: standings(
        teams.filter((team) => team.group === group).map((team) => team.name),
        finishedMatches(views.filter((view) => view.group === group)),
      ),
    }));
    return c.json({ sample, tables } satisfies TablesResponse);
  });

  app.get('/match/:id', async (c) => {
    const page = await c.env.ASSETS.fetch(new URL('/', c.req.url));
    const record = await store.match(c.req.param('id'));
    const html = await page.text();
    if (!record) return c.html(html, 404);
    const { origin, pathname } = new URL(c.req.url);
    const share = shareText(matchView(record));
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
