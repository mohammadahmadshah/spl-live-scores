import { type Context, Hono } from 'hono';
import type { MatchesResponse, MatchResponse, TablesResponse } from '../shared/api';
import { HistoryError } from '../shared/history';
import { finishedMatches, MatchError } from '../shared/match';
import { ScoringError } from '../shared/scoring';
import { standings } from '../shared/standings';
import { shareText } from '../shared/text';
import type { SourceView } from '../shared/updates';
import { senderOf, sourceOf } from './access';
import type { Database } from './db';
import { Conflict, enterScore, Implausible } from './entry';
import { InputError, scoreUpdate } from './input';
import { joinRoom, publish, type Rooms } from './live';
import { withPreview } from './preview';
import { createStore, NotFound } from './store';

export type Bindings = {
  ASSETS: { fetch(url: URL): Promise<Response> };
  DB: Database;
};

const matchId = (text: string) => (/^\d{1,9}$/.test(text) ? Number(text) : -1);

type AppContext = Context<{ Bindings: Bindings }>;

/** Cloudflare hands the app its own rooms here. */
const roomsOf = (c: AppContext) =>
  (c.executionCtx as unknown as { exports: { Room: Rooms } }).exports.Room;

const MOST_BYTES = 20_000;

async function readJson(request: Request): Promise<unknown> {
  const body = await request.text();
  if (body.length > MOST_BYTES) throw new InputError('That is too much at once.');
  try {
    return JSON.parse(body);
  } catch {
    throw new InputError('That could not be read.');
  }
}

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

  /** Who a private link belongs to, and whether it works yet. */
  app.get('/api/me', async (c) => {
    const store = createStore(c.env.DB);
    const source = await sourceOf(store, c.req.header('Authorization'));
    return source ? c.json(source satisfies SourceView) : c.json({ error: 'Unknown link' }, 401);
  });

  app.post('/api/matches/:id/scores', async (c) => {
    const store = createStore(c.env.DB);
    const source = await sourceOf(store, c.req.header('Authorization'));
    if (source?.status !== 'active') return c.json({ error: 'You cannot score this match' }, 401);
    const update = scoreUpdate(await readJson(c.req.raw));
    const match = await enterScore(store, matchId(c.req.param('id')), update, senderOf(source));
    c.executionCtx.waitUntil(publish(roomsOf(c), match));
    return c.json({ sample: await store.isSample(), match } satisfies MatchResponse);
  });

  /** New scores as they happen, for one match or for all of them. */
  app.get('/api/live', async (c) => {
    if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') {
      return c.json({ error: 'This address is for live connections' }, 426);
    }
    const match = c.req.query('match');
    if (match !== undefined) {
      const found = await createStore(c.env.DB).match(matchId(match));
      if (!found) return c.json({ error: 'Match not found' }, 404);
    }
    return joinRoom(roomsOf(c), match, c.req.raw);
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
    if (error instanceof InputError) return c.json({ error: error.message }, 400);
    if (error instanceof NotFound) return c.json({ error: error.message }, 404);
    if (error instanceof Conflict) return c.json({ error: error.message }, 409);
    if (
      error instanceof Implausible ||
      error instanceof HistoryError ||
      error instanceof MatchError ||
      error instanceof ScoringError
    ) {
      return c.json({ error: error.message }, 422);
    }
    console.error(error);
    return c.json({ error: 'Something went wrong' }, 500);
  });
  return app;
}
