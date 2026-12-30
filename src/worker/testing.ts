/** Test helpers. Not part of the site. */
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import type { Database, Statement } from './db';

/** An empty in-memory database with the real migrations applied, behaving like D1. */
export function testDatabase(): Database & { exec(sql: string): void } {
  const sqlite = new DatabaseSync(':memory:');
  const folder = new URL('../../migrations/', import.meta.url);
  for (const file of readdirSync(folder).sort()) {
    sqlite.exec(readFileSync(new URL(file, folder), 'utf8'));
  }
  const runners = new WeakMap<Statement, () => void>();
  const wrap = (statement: StatementSync, values: (string | number | null)[] = []): Statement => {
    const wrapped = methods(statement, values);
    runners.set(wrapped, () => statement.run(...values));
    return wrapped;
  };
  const methods = (statement: StatementSync, values: (string | number | null)[]): Statement => ({
    bind: (...next) => wrap(statement, next),
    first: async <T>() => (statement.get(...values) as T | undefined) ?? null,
    all: async <T>() => ({ results: statement.all(...values) as T[] }),
    run: async () => statement.run(...values),
  });
  return {
    exec: (sql) => sqlite.exec(sql),
    prepare: (sql) => wrap(sqlite.prepare(sql)),
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        // Without waiting in between, so batches cannot overlap.
        for (const statement of statements) runners.get(statement)?.();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

/** Stands in for Cloudflare's rooms and remembers what was sent to each. */
export function testContext() {
  const sent: { room: string; match: { id: string } }[] = [];
  const Room = {
    getByName: (room: string) => ({
      fetch: async () => new Response(`joined ${room}`),
      publish: async (message: string) => void sent.push({ room, ...JSON.parse(message) }),
    }),
  };
  return {
    sent,
    exports: { Room },
    waitUntil: () => {},
    passThroughOnException: () => {},
    props: {},
  };
}
