/** The part of Cloudflare D1 that this app uses. Tests run the same SQL on Node's own SQLite. */
export type Statement = {
  bind(...values: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
};
export type Database = {
  prepare(sql: string): Statement;
  /** Runs every statement or none of them. */
  batch(statements: Statement[]): Promise<unknown>;
};
