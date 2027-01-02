import { type Change, type Fixture, HistoryError, isScore, replay } from '../shared/history';
import { type MatchRecord, type MatchView, matchView, summaryOf, withAge } from '../shared/match';
import type { Stage } from '../shared/tournament';
import type { FixtureInput, TeamInput, TeamView } from '../shared/updates';
import type { Database } from './db';
import { InputError } from './input';

export type Team = TeamView;
/** Who made a change. The admin has no source. */
export type Author = { sourceId: number | null; name: string };

export type SourceKind = 'scorer' | 'reader';
export type SourceStatus = 'requested' | 'active' | 'off';
export type Source = {
  id: number;
  kind: SourceKind;
  name: string;
  status: SourceStatus;
  code: string;
};
/** The code comes from the hash, so it cannot be used to get in. */
const CODE = 'upper(substr(token_hash, 1, 4))';
const SOURCE = `id, kind, name, status, ${CODE} AS code`;

type MatchRow = {
  id: number;
  stage: Stage;
  group_name: string;
  overs: number;
  starts_at: string | null;
  stream_a: string | null;
  stream_b: string | null;
  controller: number | null;
  version: number;
  name_a: string;
  name_b: string;
  squad_a: string;
  squad_b: string;
};
type ChangeRow = { change: string; made_at: string; request_id: string | null };

/** The admin's place in `matches.controller`. */
export const ADMIN = 0;

export class NotFound extends Error {}

const MATCH = `SELECT m.id, m.stage, m.group_name, m.overs, m.starts_at, m.stream_a, m.stream_b, m.controller,
    m.version, a.name AS name_a, b.name AS name_b, a.squad AS squad_a, b.squad AS squad_b
  FROM matches m JOIN teams a ON a.id = m.team_a JOIN teams b ON b.id = m.team_b`;

/** True when a fixture's teams are in its group. Checked again while saving, in case a team moves. */
const IN_GROUP = `(? <> 'group' OR
  (SELECT COUNT(*) FROM teams WHERE id IN (?, ?) AND group_name = ?) = 2)`;

const isDuplicate = (error: unknown) => /UNIQUE constraint/i.test(String(error));

function fixtureOf(row: MatchRow): Fixture {
  const streams: Record<string, string> = {};
  if (row.stream_a) streams[row.name_a] = row.stream_a;
  if (row.stream_b) streams[row.name_b] = row.stream_b;
  return {
    id: String(row.id),
    stage: row.stage,
    group: row.group_name,
    teams: [row.name_a, row.name_b],
    overs: row.overs,
    streams,
    startsAt: row.starts_at ?? undefined,
    squads: [JSON.parse(row.squad_a), JSON.parse(row.squad_b)],
  };
}

export type Store = ReturnType<typeof createStore>;

/** What the guard sees before a change is saved. */
export type Current = { record: MatchRecord; view: MatchView; controller: number | null };

export function createStore(db: Database) {
  type ViewRow = { json: string; checkedAt: string | null };
  const parse = ({ json, checkedAt }: ViewRow) => {
    const view = JSON.parse(json) as MatchView;
    const updatedAt = [view.updatedAt, checkedAt].reduce((a, b) => ((a ?? '') > (b ?? '') ? a : b));
    return withAge({ ...view, updatedAt });
  };

  async function load(id: number) {
    const row = await db.prepare(`${MATCH} WHERE m.id = ?`).bind(id).first<MatchRow>();
    if (!row) throw new NotFound('Match not found');
    const { results } = await db
      .prepare('SELECT change, made_at, request_id FROM changes WHERE match_id = ? ORDER BY number')
      .bind(id)
      .all<ChangeRow>();
    const changes = results.map((entry) => JSON.parse(entry.change) as Change);
    const updatedAt = results.findLast((_, i) => isScore(changes[i] as Change))?.made_at;
    return { row, results, changes, updatedAt };
  }

  function build(row: MatchRow, changes: Change[], updatedAt: string | undefined) {
    const record = { ...replay(fixtureOf(row), changes), updatedAt };
    const view = matchView(record);
    return { record, view };
  }

  const saveView = (id: number, view: MatchView, version: number) =>
    db
      .prepare('UPDATE matches SET view = ?, summary = ?, version = ? WHERE id = ?')
      .bind(JSON.stringify(view), JSON.stringify(summaryOf(view)), version, id);

  /** Works a match out again after its teams or fixture details changed. */
  async function rebuild(id: number): Promise<MatchView> {
    const { row, changes, updatedAt } = await load(id);
    const { view } = build(row, changes, updatedAt);
    await saveView(id, view, row.version).run();
    return view;
  }

  async function setController(id: number, sourceId: number | null) {
    await db.prepare('UPDATE matches SET controller = ? WHERE id = ?').bind(sourceId, id).run();
  }

  /** The table of a group only has room for matches between its own teams. */
  async function checkGroup({ stage, group, teamA, teamB }: FixtureInput) {
    if (stage !== 'group') return;
    const { results } = await db
      .prepare('SELECT id, name, group_name FROM teams WHERE id IN (?, ?)')
      .bind(teamA, teamB)
      .all<{ id: number; name: string; group_name: string }>();
    const a = results.find((team) => team.id === teamA);
    const b = results.find((team) => team.id === teamB);
    if (!a || !b) throw new InputError('That team does not exist.');
    if (a.group_name !== b.group_name) {
      throw new HistoryError(
        `${a.name} are in Group ${a.group_name} and ${b.name} are in Group ${b.group_name}, so this cannot be a group match.`,
      );
    }
    if (a.group_name !== group) {
      throw new HistoryError(
        `${a.name} and ${b.name} are in Group ${a.group_name}, not Group ${group}.`,
      );
    }
  }

  return {
    async isSample() {
      const row = await db
        .prepare("SELECT value FROM settings WHERE key = 'sample'")
        .first<{ value: string }>();
      return row?.value === '1';
    },

    async teams(): Promise<Team[]> {
      const { results } = await db
        .prepare('SELECT id, name, group_name, squad FROM teams ORDER BY group_name, name')
        .all<{ id: number; name: string; group_name: string; squad: string }>();
      return results.map(({ id, name, group_name, squad }) => ({
        id,
        name,
        group: group_name,
        squad: JSON.parse(squad),
      }));
    },

    /** Every match, without the over by over and the scorecards. */
    async matches(): Promise<MatchView[]> {
      const { results } = await db
        .prepare('SELECT summary AS json, checked_at AS checkedAt FROM matches ORDER BY id')
        .all<ViewRow>();
      return results.map(parse);
    },

    /** Group matches with a team from another group, so no table counts them. */
    async leftOut(): Promise<string[]> {
      const { results } = await db
        .prepare(
          `SELECT m.id FROM matches m JOIN teams a ON a.id = m.team_a JOIN teams b ON b.id = m.team_b
           WHERE m.stage = 'group' AND (a.group_name <> m.group_name OR b.group_name <> m.group_name)`,
        )
        .all<{ id: number }>();
      return results.map(({ id }) => String(id));
    },

    /** Finished matches in full, for the statistics. */
    async finishedMatches(): Promise<MatchView[]> {
      const { results } = await db
        .prepare(
          `SELECT view AS json, checked_at AS checkedAt FROM matches
           WHERE json_extract(summary, '$.status') = 'finished' ORDER BY id`,
        )
        .all<ViewRow>();
      return results.map(parse);
    },

    async match(id: number): Promise<MatchView | null> {
      const row = await db
        .prepare('SELECT view AS json, checked_at AS checkedAt FROM matches WHERE id = ?')
        .bind(id)
        .first<ViewRow>();
      return row && parse(row);
    },

    /** The fixture as the admin edits it. */
    async fixture(id: number) {
      return db
        .prepare(
          `SELECT stage, group_name AS "group", team_a AS teamA, team_b AS teamB, overs,
             starts_at AS startsAt, stream_a AS streamA, stream_b AS streamB
           FROM matches WHERE id = ?`,
        )
        .bind(id)
        .first<FixtureInput>();
    },

    async history(id: number) {
      const { results } = await db
        .prepare(
          `SELECT number, change, made_by AS madeBy, made_at AS madeAt FROM changes
           WHERE match_id = ? ORDER BY number DESC LIMIT 50`,
        )
        .bind(id)
        .all<{ number: number; change: string; madeBy: string; madeAt: string }>();
      return results.map((row) => ({ ...row, change: JSON.parse(row.change) as Change }));
    },

    /**
     * Adds to a match's history and returns the new view. `decide` sees the match as it is now and
     * returns the changes to make, or throws to refuse. No changes means the score was checked and is
     * still right, or that someone only takes control.
     */
    async change(
      id: number,
      author: Author,
      decide: (current: Current) => Change[],
      {
        requestId = null,
        takeControl,
        check,
      }: {
        requestId?: string | null;
        takeControl?: boolean;
        /** Looks at the match as it would become, and throws to refuse. */
        check?: (view: MatchView) => void;
      } = {},
    ): Promise<MatchView> {
      for (let attempt = 0; attempt < 5; attempt++) {
        const { row, results, changes, updatedAt } = await load(id);
        const now = build(row, changes, updatedAt);
        if (requestId && results.some((entry) => entry.request_id === requestId)) return now.view;

        const added = decide({ ...now, controller: row.controller });
        if (added.length === 0 && takeControl) {
          await setController(id, author.sourceId ?? ADMIN);
          return now.view;
        }
        if (added.length === 0) {
          const checkedAt = new Date().toISOString();
          await db
            .prepare('UPDATE matches SET checked_at = ? WHERE id = ?')
            .bind(checkedAt, id)
            .run();
          return withAge({ ...now.view, updatedAt: checkedAt });
        }
        const madeAt = new Date().toISOString();
        const changed = added.some(isScore) ? madeAt : updatedAt;
        const { view } = build(row, [...changes, ...added], changed);
        check?.(view);
        const statements = added.map((change, i) =>
          db
            .prepare(
              `INSERT INTO changes (match_id, number, change, source_id, made_by, made_at, request_id)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              id,
              row.version + 1 + i,
              JSON.stringify(change),
              author.sourceId,
              author.name,
              madeAt,
              i === 0 ? requestId : null,
            ),
        );
        statements.push(saveView(id, view, row.version + added.length));
        if (takeControl) {
          statements.push(
            db
              .prepare('UPDATE matches SET controller = ? WHERE id = ?')
              .bind(author.sourceId ?? ADMIN, id),
          );
        }
        try {
          await db.batch(statements);
          return view;
        } catch (error) {
          // Somebody else changed the match in between. Look again and decide again.
          if (!isDuplicate(error)) throw error;
        }
      }
      throw new HistoryError('The match is being changed by someone else. Try again.');
    },

    /** Who is scoring a match right now. */
    async scoredBy(id: number): Promise<{ id: number; name: string } | null> {
      return db
        .prepare(
          `SELECT m.controller AS id, COALESCE(s.name, 'Admin') AS name
           FROM matches m LEFT JOIN sources s ON s.id = m.controller
           WHERE m.id = ? AND m.controller IS NOT NULL`,
        )
        .bind(id)
        .first<{ id: number; name: string }>();
    },

    setController,

    async addSource(kind: SourceKind, name: string, tokenHash: string, status: SourceStatus) {
      const row = await db
        .prepare(
          `INSERT INTO sources (kind, name, token_hash, status, created_at)
           VALUES (?, ?, ?, ?, ?) RETURNING ${SOURCE}`,
        )
        .bind(kind, name, tokenHash, status, new Date().toISOString())
        .first<Source>();
      if (!row) throw new Error('The source was not saved');
      return row;
    },

    async sourceByToken(tokenHash: string) {
      return db
        .prepare(`SELECT ${SOURCE} FROM sources WHERE token_hash = ?`)
        .bind(tokenHash)
        .first<Source>();
    },

    async waitingScorers(): Promise<number> {
      const row = await db
        .prepare("SELECT COUNT(*) AS waiting FROM sources WHERE status = 'requested'")
        .first<{ waiting: number }>();
      return row?.waiting ?? 0;
    },

    async sources(): Promise<Source[]> {
      const { results } = await db
        .prepare(`SELECT ${SOURCE} FROM sources ORDER BY id DESC`)
        .all<Source>();
      return results;
    },

    /**
     * Switching a source off also takes it off any match it was scoring. A request that was never
     * approved is deleted instead, so it cannot be mistaken for someone who was checked.
     */
    async setSourceStatus(id: number, code: string, status: SourceStatus) {
      // A new request can get the number of a deleted one, so the code has to match too.
      const found = `SELECT id FROM sources WHERE id = ? AND ${CODE} = ?`;
      if (!(await db.prepare(found).bind(id, code).first())) {
        throw new NotFound('This request or link no longer exists');
      }
      const off = [
        `UPDATE matches SET controller = NULL WHERE controller = (${found})`,
        `DELETE FROM sources WHERE id = (${found}) AND status = 'requested'`,
      ].map((sql) => db.prepare(sql).bind(id, code));
      await db.batch([
        ...(status === 'off' ? off : []),
        db.prepare(`UPDATE sources SET status = ? WHERE id = (${found})`).bind(status, id, code),
      ]);
    },

    async saveFixture(id: number | null, input: FixtureInput): Promise<MatchView> {
      await checkGroup(input);
      const values = [
        input.stage,
        input.group,
        input.teamA,
        input.teamB,
        input.overs,
        input.startsAt,
        input.streamA,
        input.streamB,
      ];
      const inGroup = [input.stage, input.teamA, input.teamB, input.group];
      const moved = () => new HistoryError('A team moved to another group just now. Try again.');
      if (id !== null) {
        const old = await load(id);
        const teams = await db
          .prepare('SELECT team_a, team_b FROM matches WHERE id = ?')
          .bind(id)
          .first<{ team_a: number; team_b: number }>();
        const sameTeams = teams?.team_a === input.teamA && teams.team_b === input.teamB;
        if (old.changes.some(({ type }) => type !== 'details') && !sameTeams) {
          throw new HistoryError('The teams cannot change once the match has a score.');
        }
        const { details } = build(old.row, old.changes, old.updatedAt).record;
        if (!sameTeams && (details?.toss || details?.playerOfMatch)) {
          throw new HistoryError(
            'The toss and the player of the match belong to the old teams. Empty them under Match details first.',
          );
        }
        const saved = await db
          .prepare(
            `UPDATE matches SET stage = ?, group_name = ?, team_a = ?, team_b = ?, overs = ?, starts_at = ?,
               stream_a = ?, stream_b = ? WHERE id = ? AND ${IN_GROUP} RETURNING id`,
          )
          .bind(...values, id, ...inGroup)
          .first();
        if (!saved) throw moved();
        return rebuild(id);
      }
      const row = await db
        .prepare(
          `INSERT INTO matches
             (stage, group_name, team_a, team_b, overs, starts_at, stream_a, stream_b, summary, view)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, '{}', '{}' WHERE ${IN_GROUP} RETURNING id`,
        )
        .bind(...values, ...inGroup)
        .first<{ id: number }>();
      if (!row) throw moved();
      return rebuild(row.id);
    },

    async deleteMatch(id: number) {
      // Its changes go with it.
      const found = await db
        .prepare('DELETE FROM matches WHERE id = ? RETURNING id')
        .bind(id)
        .first();
      if (!found) throw new NotFound('Match not found');
    },

    /** Returns the matches that show this team, so open pages can be told. */
    async saveTeam(id: number | null, { name, group, squad }: TeamInput) {
      const values = [name, group, JSON.stringify(squad)];
      if (id === null) {
        await db
          .prepare('INSERT INTO teams (name, group_name, squad) VALUES (?, ?, ?)')
          .bind(...values)
          .run();
        return [];
      }
      // A group match holds both its teams in that group.
      const saved = await db
        .prepare(
          `UPDATE teams SET name = ?, group_name = ?, squad = ? WHERE id = ? AND (group_name = ? OR NOT EXISTS
             (SELECT 1 FROM matches m WHERE teams.id IN (m.team_a, m.team_b)
              AND m.stage = 'group' AND m.group_name = teams.group_name))
           RETURNING id`,
        )
        .bind(...values, id, group)
        .first();
      if (!saved) {
        const team = await db
          .prepare('SELECT name, group_name AS "from" FROM teams WHERE id = ?')
          .bind(id)
          .first<{ name: string; from: string }>();
        if (!team) throw new NotFound('Team not found');
        throw new HistoryError(
          `${team.name} have a match in Group ${team.from}, so they cannot move to Group ${group}. To move them, delete their group matches first.`,
        );
      }
      const { results } = await db
        .prepare('SELECT id FROM matches WHERE team_a = ? OR team_b = ?')
        .bind(id, id)
        .all<{ id: number }>();
      const views: MatchView[] = [];
      for (const match of results) views.push(await rebuild(match.id));
      return views;
    },

    async deleteTeam(id: number) {
      const found = await db
        .prepare('DELETE FROM teams WHERE id = ? RETURNING id')
        .bind(id)
        .first();
      if (!found) throw new NotFound('Team not found');
    },
  };
}
