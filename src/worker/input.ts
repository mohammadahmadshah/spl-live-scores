/** Checks everything that comes in from outside. Nothing is saved without passing through here. */
import type { BallEvent, BattingEntry, BowlingEntry, Extra, InningsEvent } from '../shared/scoring';
import type { ScoreUpdate } from '../shared/updates';

export class InputError extends Error {}

type Fields = Record<string, unknown>;

const fail = (message: string): never => {
  throw new InputError(message);
};

export const object = (value: unknown, name: string): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : fail(`${name} is missing.`);

export const list = <T>(
  value: unknown,
  name: string,
  most: number,
  read: (item: unknown) => T,
): T[] =>
  Array.isArray(value) && value.length <= most
    ? value.map(read)
    : fail(`${name} must be a list of up to ${most}.`);

export const whole = (value: unknown, name: string, most: number, least = 0): number =>
  typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most
    ? value
    : fail(`${name} must be a whole number from ${least} to ${most}.`);

export function text(value: unknown, name: string, most = 40): string {
  // Control and invisible direction characters could disguise a name.
  const clean =
    typeof value === 'string'
      ? value.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
      : fail(`${name} is missing.`);
  if (!clean) return fail(`${name} is missing.`);
  if (clean.length > most) return fail(`${name} can have up to ${most} characters.`);
  return clean;
}

export const oneOf = <T extends string>(value: unknown, name: string, choices: readonly T[]): T =>
  choices.find((choice) => choice === value) ?? fail(`${name} must be ${choices.join(' or ')}.`);

export const flag = (value: unknown, name: string): boolean =>
  typeof value === 'boolean' ? value : fail(`${name} must be yes or no.`);

/** Reads a field that may be left out. */
const optional = <T>(value: unknown, read: (value: unknown) => T): T | undefined =>
  value === undefined || value === null ? undefined : read(value);

/** Drops the fields that were left out, so they do not end up in the database. */
const compact = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;

const EXTRAS: readonly Extra[] = ['wide', 'no-ball', 'bye', 'leg-bye'];

function ball(value: unknown): BallEvent {
  const fields = object(value, 'Ball');
  const name = (key: string) => optional(fields[key], (entry) => text(entry, 'Name'));
  return compact<BallEvent>({
    type: 'ball',
    runs: whole(fields.runs, 'Runs', 7),
    extra: optional(fields.extra, (entry) => oneOf(entry, 'Extra', EXTRAS)),
    offBat: optional(fields.offBat, (entry) => flag(entry, 'Off the bat')),
    wicket: optional(fields.wicket, (entry) => flag(entry, 'Wicket')),
    batter: name('batter'),
    bowler: name('bowler'),
    out: name('out'),
    howOut: name('howOut'),
  });
}

const batting = (value: unknown): BattingEntry => {
  const fields = object(value, 'Batter');
  return compact<BattingEntry>({
    name: text(fields.name, 'Batter'),
    runs: whole(fields.runs, 'Runs', 400),
    balls: whole(fields.balls, 'Balls', 300),
    fours: optional(fields.fours, (entry) => whole(entry, 'Fours', 100)) ?? null,
    sixes: optional(fields.sixes, (entry) => whole(entry, 'Sixes', 100)) ?? null,
    out: flag(fields.out, 'Out'),
    howOut: optional(fields.howOut, (entry) => text(entry, 'How out', 60)),
  });
};

const bowling = (value: unknown): BowlingEntry => {
  const fields = object(value, 'Bowler');
  return {
    name: text(fields.name, 'Bowler'),
    balls: whole(fields.balls, 'Balls bowled', 300),
    runs: whole(fields.runs, 'Runs conceded', 400),
    wickets: whole(fields.wickets, 'Wickets', 10),
  };
};

export function inningsEvent(value: unknown): InningsEvent {
  const fields = object(value, 'Event');
  const type = oneOf(fields.type, 'Event type', ['ball', 'set', 'end', 'card'] as const);
  if (type === 'ball') return ball(fields);
  if (type === 'end') return { type };
  if (type === 'card') {
    return {
      type,
      batting: list(fields.batting, 'Batting', 11, batting),
      bowling: list(fields.bowling, 'Bowling', 11, bowling),
      complete: flag(fields.complete, 'Complete'),
    };
  }
  return compact<InningsEvent>({
    type,
    runs: whole(fields.runs, 'Runs', 720),
    wickets: whole(fields.wickets, 'Wickets', 10),
    balls: whole(fields.balls, 'Balls', 300),
    over: optional(fields.over, (entry) => list(entry, 'Over', 20, ball)),
    batters: optional(fields.batters, (entry) =>
      list(entry, 'Batters', 2, (item) => {
        const batter = object(item, 'Batter');
        return {
          name: text(batter.name, 'Batter'),
          runs: whole(batter.runs, 'Runs', 400),
          balls: whole(batter.balls, 'Balls', 300),
        };
      }),
    ),
    bowler: optional(fields.bowler, bowling),
    correction: optional(fields.correction, (entry) => flag(entry, 'Correction')),
  });
}

export function scoreUpdate(value: unknown): ScoreUpdate {
  const fields = object(value, 'Update');
  const event = object(fields.event, 'Event');
  return {
    requestId: text(fields.requestId, 'Request', 64),
    innings: optional(fields.innings, (entry) => (whole(entry, 'Innings', 2, 1) === 1 ? 1 : 2)),
    team: optional(fields.team, (entry) => text(entry, 'Team')),
    event: event.type === 'undo' ? { type: 'undo' } : inningsEvent(event),
    takeOver: optional(fields.takeOver, (entry) => flag(entry, 'Take over')),
  };
}
