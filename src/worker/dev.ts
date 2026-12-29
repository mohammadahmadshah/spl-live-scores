import type { Database } from './db';
import { seedSample } from './sample';

const migrations = import.meta.glob<string>('../../migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const TABLES = ['changes', 'matches', 'sources', 'teams', 'settings'];

/** Starts the local database again from nothing, with the sample matches. */
export async function resetDatabase(db: Database) {
  const drops = TABLES.map((table) => `DROP TABLE IF EXISTS ${table}`);
  const creates = Object.keys(migrations)
    .sort()
    .flatMap((file) => (migrations[file] ?? '').replace(/--.*$/gm, '').split(';'))
    .filter((sql) => sql.trim());
  await db.batch([...drops, ...creates].map((sql) => db.prepare(sql)));
  await seedSample(db);
}
