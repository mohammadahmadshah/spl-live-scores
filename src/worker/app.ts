import { type Context, Hono } from 'hono';
import type {
  MatchesResponse,
  MatchResponse,
  PlayerResponse,
  StatsResponse,
  TablesResponse,
} from '../shared/api';
import { HistoryError } from '../shared/history';
import { MatchError, unconfirmed } from '../shared/match';
import { ScoringError } from '../shared/scoring';
import { hasFigures, playerPage, playerStats } from '../shared/stats';
import { shareText } from '../shared/text';
import { countedMatches, tournament } from '../shared/tournament';
import type { ScoringResponse, SourceView } from '../shared/updates';
import { hash, newToken, senderOf, sourceOf } from './access';
import { adminOf, adminRoutes } from './admin';
import type { Database } from './db';
import { Conflict, enterScore, Implausible, type Sender } from './entry';
import { InputError, object, scoreUpdate, username } from './input';
import { joinRoom, publish } from './live';
import { withPreview } from './preview';
import { matchId, readJson, roomsOf, visitor } from './request';
import { ADMIN, createStore, NotFound, type Store } from './store';

export type Bindings = {
  ASSETS: { fetch(url: URL): Promise<Response> };
  DB: Database;
  ADMIN_PASSWORD?: string;
  ATTEMPTS: { limit(options: { key: string }): Promise<{ success: boolean }> };
};

export type AppEnv = { Bindings: Bindings };

/** More than this many people waiting means someone is flooding the list. */
const MOST_WAITING = 50;

export function createApp() {
  const app = new Hono<AppEnv>();

  app.get('/api/health', (c) => c.json({ ok: true }));

  app.get('/api/matches', async (c) => {
    const store = createStore(c.env.DB);
    const [sample, matches] = await Promise.all([store.isSample(), store.matches()]);
    return c.json({ sample, matches } satisfies MatchesResponse);
  });

  app.get('/api/matches/:id', async (c) => {
    const store = createStore(c.env.DB);
    const id = matchId(c.req.param('id'));
    const [sample, match, teams] = await Promise.all([
      store.isSample(),
      store.match(id),
      store.teams(),
    ]);
    if (!match) return c.json({ error: 'Match not found' }, 404);
    const squad = (name: string) => teams.find((team) => team.name === name)?.squad ?? [];
    const squads: [string[], string[]] = [squad(match.teams[0]), squad(match.teams[1])];
    return c.json({ sample, match, squads } satisfies MatchResponse);
  });

  app.get('/api/tables', async (c) => {
    const store = createStore(c.env.DB);
    const [sample, teams, matches] = await Promise.all([
      store.isSample(),
      store.teams(),
      store.matches(),
    ]);
    return c.json({
      sample,
      ...tournament(teams, matches),
      unconfirmed: unconfirmed(countedMatches(teams, matches)),
    } satisfies TablesResponse);
  });

  app.get('/api/stats', async (c) => {
    const store = createStore(c.env.DB);
    const [sample, matches] = await Promise.all([store.isSample(), store.finishedMatches()]);
    return c.json({
      sample,
      stats: playerStats(matches),
      unconfirmed: unconfirmed(matches.filter(hasFigures)),
    } satisfies StatsResponse);
  });

  app.get('/api/players/:team/:name{.+}', async (c) => {
    const store = createStore(c.env.DB);
    const [sample, teams, matches] = await Promise.all([
      store.isSample(),
      store.teams(),
      store.finishedMatches(),
    ]);
    const team = teams.find(({ name }) => name === c.req.param('team'));
    const player = team && playerPage(team, c.req.param('name'), matches);
    if (!player) return c.json({ error: 'Player not found' }, 404);
    return c.json({
      sample,
      player,
      unconfirmed: unconfirmed(player.matches.map(({ match }) => match)),
    } satisfies PlayerResponse);
  });

  /** Who a private link belongs to, and whether it works yet. */
  app.get('/api/me', async (c) => {
    const store = createStore(c.env.DB);
    const source = await sourceOf(store, c.req.header('Authorization'));
    if (!source) return c.json({ error: 'Unknown link' }, 401);
    const admin = source.kind !== 'reader' && (await adminOf(c));
    return c.json({
      ...source,
      ...(admin && { name: admin.name, status: 'active' as const }),
    } satisfies SourceView);
  });

  /** The admin, also in a browser that holds a scorer's link, or an active scorer or reader. */
  async function senderFor(c: Context<AppEnv>, store: Store): Promise<Sender | null> {
    const source = await sourceOf(store, c.req.header('Authorization'));
    const admin = source?.kind !== 'reader' && (await adminOf(c));
    if (admin) return admin;
    return source?.status === 'active' ? senderOf(source) : null;
  }

  /** What the scoring page shows. */
  app.get('/api/scoring/:id', async (c) => {
    const store = createStore(c.env.DB);
    const sender = await senderFor(c, store);
    if (!sender) return c.json({ error: 'You cannot score this match' }, 401);
    const id = matchId(c.req.param('id'));
    const [sample, match, scoredBy, teams] = await Promise.all([
      store.isSample(),
      store.match(id),
      store.scoredBy(id),
      store.teams(),
    ]);
    if (!match) return c.json({ error: 'Match not found' }, 404);
    const squad = (name: string) => teams.find((team) => team.name === name)?.squad ?? [];
    return c.json({
      sample,
      admin: sender.role === 'admin',
      match,
      scoredBy: scoredBy && {
        name: scoredBy.name,
        you: scoredBy.id === (sender.sourceId ?? ADMIN),
      },
      squads: [squad(match.teams[0]), squad(match.teams[1])],
    } satisfies ScoringResponse);
  });

  app.post('/api/matches/:id/scores', async (c) => {
    const store = createStore(c.env.DB);
    const sender = await senderFor(c, store);
    if (!sender) return c.json({ error: 'You cannot score this match' }, 401);
    const update = scoreUpdate(await readJson(c.req.raw));
    const match = await enterScore(store, matchId(c.req.param('id')), update, sender);
    c.executionCtx.waitUntil(publish(roomsOf(c), match));
    return c.json({ sample: await store.isSample(), match } satisfies Omit<
      MatchResponse,
      'squads'
    >);
  });

  /** Anyone may ask to score. Their link works once the admin says yes. */
  app.post('/api/scorers', async (c) => {
    const { success } = await c.env.ATTEMPTS.limit({ key: `scorer ${visitor(c)}` });
    if (!success) return c.json({ error: 'Too many tries. Wait a minute.' }, 429);
    const store = createStore(c.env.DB);
    const name = username(object(await readJson(c.req.raw), 'Request').name);
    if ((await store.waitingScorers()) >= MOST_WAITING) {
      return c.json({ error: 'Too many people are waiting. Try again later.' }, 429);
    }
    const token = newToken();
    const source = await store.addSource('scorer', name, await hash(token), 'requested');
    return c.json({ source, token });
  });

  app.route('/api/admin', adminRoutes());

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
