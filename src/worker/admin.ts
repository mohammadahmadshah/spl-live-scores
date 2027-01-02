import { type Context, Hono } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { Change, TeamSide } from '../shared/history';
import type { MatchView } from '../shared/match';
import type {
  AdminAction,
  AdminMatch,
  AdminOverview,
  LeftOutResponse,
  TotalInput,
} from '../shared/updates';
import { hash, newToken } from './access';
import type { AppEnv } from './app';
import { Conflict, Implausible, type Sender } from './entry';
import {
  adminAction,
  fixtureInput,
  InputError,
  object,
  oneOf,
  teamInput,
  text,
  username,
} from './input';
import { publish } from './live';
import { matchId, readJson, roomsOf, visitor } from './request';
import { createStore, NotFound } from './store';

const COOKIE = 'admin';
const SIGNED_IN_FOR = 30 * 24 * 60 * 60;
const SHORTEST_PASSWORD = 12;
const cookieOptions = {
  prefix: 'host',
  path: '/',
  httpOnly: true,
  secure: true,
  sameSite: 'Strict',
} as const;

const ADMIN_SENDER: Sender = { role: 'admin', sourceId: null, name: 'Admin' };

/** Changing the password signs everyone out, because it also signs the cookie. */
export async function adminOf(c: Context<AppEnv>): Promise<Sender | null> {
  const password = c.env.ADMIN_PASSWORD;
  if (!password || password.length < SHORTEST_PASSWORD) return null;
  const until = await getSignedCookie(c, password, COOKIE, 'host');
  return until && Number(until) > Date.now() ? ADMIN_SENDER : null;
}

function changesFor(action: Exclude<AdminAction, { type: 'release' }>, view: MatchView): Change[] {
  const side = (team: string): TeamSide => {
    if (!view.teams.includes(team)) throw new Implausible(`${team} is not in this match.`);
    return team === view.teams[0] ? 'a' : 'b';
  };
  if (action.type === 'super-over') {
    return [{ type: 'super-over', winner: action.winner ? side(action.winner) : null }];
  }
  if (action.type === 'result') {
    const innings = action.innings.map(({ team, ...total }: TotalInput) => ({
      team: side(team),
      events: [{ type: 'set' as const, ...total }],
    }));
    return [{ type: 'result', innings }];
  }
  if (action.type === 'details') {
    const { toss } = action;
    return [{ ...action, toss: toss && { ...toss, winner: side(toss.winner) } }];
  }
  return [action];
}

/** Refuses a state that the admin cannot have meant. */
function checkOutcome(action: AdminAction) {
  return (view: MatchView) => {
    if (action.type === 'result' && !view.result && view.status !== 'super-over') {
      throw new Implausible(
        'These scores do not finish the match. Check who batted first, the wickets and the overs.',
      );
    }
    if (
      action.type === 'super-over' &&
      action.winner &&
      !(view.result && 'bySuperOver' in view.result)
    ) {
      throw new Implausible('Only level scores go to a super over.');
    }
    const first = view.innings[0]?.team;
    if (action.type === 'details' && action.toss && first) {
      const { winner, chose } = action.toss;
      if ((winner === first) !== (chose === 'bat')) {
        throw new Implausible(`${first} batted first, so that cannot be how the toss went.`);
      }
    }
    if (action.type === 'confirm' && action.value && !view.result && !view.noResult) {
      throw new Implausible('The match has no result to confirm yet.');
    }
  };
}

/** Everything under /api/admin. Each address except signing in needs the admin's cookie. */
export function adminRoutes() {
  const admin = new Hono<AppEnv>();

  admin.post('/login', async (c) => {
    const expected = c.env.ADMIN_PASSWORD;
    if (!expected || expected.length < SHORTEST_PASSWORD) {
      return c.json({ error: 'No admin password has been set up' }, 503);
    }
    const { success } = await c.env.ATTEMPTS.limit({ key: `login ${visitor(c)}` });
    if (!success) return c.json({ error: 'Too many tries. Wait a minute.' }, 429);
    const { password } = object(await readJson(c.req.raw), 'Password');
    // Comparing hashes takes the same time however much of the password is right.
    if (typeof password !== 'string' || (await hash(password)) !== (await hash(expected))) {
      return c.json({ error: 'That is not the password' }, 401);
    }
    const until = String(Date.now() + SIGNED_IN_FOR * 1000);
    await setSignedCookie(c, COOKIE, until, expected, { ...cookieOptions, maxAge: SIGNED_IN_FOR });
    return c.json({ ok: true });
  });

  admin.use('*', async (c, next) => {
    if (!(await adminOf(c))) return c.json({ error: 'Sign in first' }, 401);
    await next();
  });

  admin.post('/logout', (c) => {
    deleteCookie(c, COOKIE, cookieOptions);
    return c.json({ ok: true });
  });

  admin.get('/', async (c) => {
    const store = createStore(c.env.DB);
    const [sample, teams, sources] = await Promise.all([
      store.isSample(),
      store.teams(),
      store.sources(),
    ]);
    return c.json({ sample, teams, sources } satisfies AdminOverview);
  });

  const tell = (c: Context<AppEnv>, ...matches: MatchView[]) => {
    for (const match of matches) c.executionCtx.waitUntil(publish(roomsOf(c), match));
  };

  admin.post('/teams', async (c) => {
    await createStore(c.env.DB).saveTeam(null, teamInput(await readJson(c.req.raw)));
    return c.json({ ok: true });
  });
  admin.put('/teams/:id', async (c) => {
    const team = teamInput(await readJson(c.req.raw));
    tell(c, ...(await createStore(c.env.DB).saveTeam(matchId(c.req.param('id')), team)));
    return c.json({ ok: true });
  });
  admin.delete('/teams/:id', async (c) => {
    await createStore(c.env.DB).deleteTeam(matchId(c.req.param('id')));
    return c.json({ ok: true });
  });

  admin.post('/matches', async (c) => {
    const fixture = fixtureInput(await readJson(c.req.raw));
    const match = await createStore(c.env.DB).saveFixture(null, fixture);
    return c.json({ id: match.id });
  });
  admin.put('/matches/:id', async (c) => {
    const fixture = fixtureInput(await readJson(c.req.raw));
    const id = matchId(c.req.param('id'));
    tell(c, await createStore(c.env.DB).saveFixture(id, fixture));
    return c.json({ ok: true });
  });
  admin.delete('/matches/:id', async (c) => {
    await createStore(c.env.DB).deleteMatch(matchId(c.req.param('id')));
    return c.json({ ok: true });
  });

  admin.get('/left-out', async (c) =>
    c.json({ matches: await createStore(c.env.DB).leftOut() } satisfies LeftOutResponse),
  );

  admin.get('/matches/:id', async (c) => {
    const store = createStore(c.env.DB);
    const id = matchId(c.req.param('id'));
    const [sample, match, fixture, scoredBy, history, teams] = await Promise.all([
      store.isSample(),
      store.match(id),
      store.fixture(id),
      store.scoredBy(id),
      store.history(id),
      store.teams(),
    ]);
    if (!match || !fixture) throw new NotFound('Match not found');
    const squad = (team: number) => teams.find((entry) => entry.id === team)?.squad ?? [];
    return c.json({
      sample,
      admin: true,
      match,
      fixture,
      scoredBy: scoredBy && { name: scoredBy.name, you: scoredBy.id === 0 },
      squads: [squad(fixture.teamA), squad(fixture.teamB)],
      history,
    } satisfies AdminMatch);
  });

  admin.post('/matches/:id/actions', async (c) => {
    const store = createStore(c.env.DB);
    const id = matchId(c.req.param('id'));
    const action = adminAction(await readJson(c.req.raw));
    if (action.type === 'release') {
      if (!(await store.match(id))) throw new NotFound('Match not found');
      await store.setController(id, null);
      return c.json({ ok: true });
    }
    const match = await store.change(id, ADMIN_SENDER, ({ view }) => changesFor(action, view), {
      check: checkOutcome(action),
    });
    tell(c, match);
    return c.json({ ok: true });
  });

  /** The token is only ever in this answer. */
  admin.post('/sources', async (c) => {
    const fields = object(await readJson(c.req.raw), 'Source');
    const kind = oneOf(fields.kind, 'Kind', ['scorer', 'reader'] as const);
    const token = newToken();
    const name = kind === 'scorer' ? username(fields.name) : text(fields.name, 'Name');
    const source = await createStore(c.env.DB).addSource(kind, name, await hash(token), 'active');
    return c.json({ source, token });
  });
  admin.put('/sources/:id', async (c) => {
    const fields = object(await readJson(c.req.raw), 'Source');
    const status = oneOf(fields.status, 'Status', ['active', 'off'] as const);
    const code = text(fields.code, 'Code');
    await createStore(c.env.DB).setSourceStatus(matchId(c.req.param('id')), code, status);
    return c.json({ ok: true });
  });

  admin.onError((error) => {
    // Say what is wrong instead of passing on the database's words.
    if (/UNIQUE constraint/i.test(String(error))) throw new Conflict('That name is already taken.');
    if (/FOREIGN KEY constraint/i.test(String(error))) {
      throw new InputError('That team is used by a match, or does not exist.');
    }
    throw error;
  });
  return admin;
}
