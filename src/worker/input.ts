/** Checks everything that comes in from outside. Nothing is saved without passing through here. */

import { playerKey } from '../shared/players';
import type {
  BallEvent,
  BattingEntry,
  BowlerFigures,
  BowlingEntry,
  Extra,
  InningsEvent,
} from '../shared/scoring';
import { parseStream } from '../shared/streams';
import { STAGES } from '../shared/tournament';
import type {
  AdminAction,
  FixtureInput,
  ScoreUpdate,
  TeamInput,
  TotalInput,
} from '../shared/updates';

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

/** Scorers and the admin see this name, so it must not be an email address. */
export function username(value: unknown): string {
  const name = text(value, 'SPL username');
  return /\S\s*@\s*\S+\s*\.\s*\S/.test(name)
    ? fail('That is an email address. Enter an SPL username instead.')
    : name;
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
    // The game sometimes counts a boundary as 7, 8 or 9.
    runs: whole(fields.runs, 'Runs', 9),
    extra: optional(fields.extra, (entry) => oneOf(entry, 'Extra', EXTRAS)),
    offBat: optional(fields.offBat, (entry) => flag(entry, 'Off the bat')),
    wicket: optional(fields.wicket, (entry) => flag(entry, 'Wicket')),
    batter: name('batter'),
    bowler: name('bowler'),
    out: name('out'),
    partnerOut: optional(fields.partnerOut, (entry) => flag(entry, 'Other batter out')),
    howOut: name('howOut'),
    fielder: name('fielder'),
  });
}

/** On a typed in card a figure can be unknown, but not simply missing. */
const known = (value: unknown, name: string, most: number) =>
  value === null ? null : whole(value, name, most);

const batting = (value: unknown): BattingEntry => {
  const fields = object(value, 'Batter');
  return compact<BattingEntry>({
    name: text(fields.name, 'Batter'),
    runs: known(fields.runs, 'Runs', 400),
    balls: known(fields.balls, 'Balls', 300),
    fours: optional(fields.fours, (entry) => whole(entry, 'Fours', 100)) ?? null,
    sixes: optional(fields.sixes, (entry) => whole(entry, 'Sixes', 100)) ?? null,
    out: flag(fields.out, 'Out'),
    howOut: optional(fields.howOut, (entry) => text(entry, 'How out', 60)),
    bowler: optional(fields.bowler, (entry) => text(entry, 'Bowler')),
    fielder: optional(fields.fielder, (entry) => text(entry, 'Fielder')),
  });
};

const bowler = (value: unknown): BowlerFigures => {
  const fields = object(value, 'Bowler');
  return {
    name: text(fields.name, 'Bowler'),
    balls: whole(fields.balls, 'Balls bowled', 300),
    runs: whole(fields.runs, 'Runs conceded', 400),
    wickets: whole(fields.wickets, 'Wickets', 10),
  };
};

const bowling = (value: unknown): BowlingEntry => {
  const fields = object(value, 'Bowler');
  return {
    name: text(fields.name, 'Bowler'),
    balls: known(fields.balls, 'Balls bowled', 300),
    runs: known(fields.runs, 'Runs conceded', 400),
    wickets: known(fields.wickets, 'Wickets', 10),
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
    bowler: optional(fields.bowler, bowler),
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
    event:
      event.type === 'undo' || event.type === 'take-over'
        ? { type: event.type }
        : inningsEvent(event),
    takeOver: optional(fields.takeOver, (entry) => flag(entry, 'Take over')),
  };
}

export function teamInput(value: unknown): TeamInput {
  const fields = object(value, 'Team');
  const squad = list(fields.squad, 'Squad', 30, (item) => text(item, 'Player'));
  const keys = squad.map(playerKey);
  const twice = squad.find((_, i) => keys.indexOf(keys[i] ?? '') !== i);
  if (twice) fail(`${twice} looks like another player in this squad.`);
  return { name: text(fields.name, 'Team name'), group: text(fields.group, 'Group', 10), squad };
}

const link = (value: unknown): string | null => {
  if (value === undefined || value === null || value === '') return null;
  const url = text(value, 'Stream link', 300);
  return parseStream(url) ? url : fail('Stream links must be https links to YouTube or Twitch.');
};

/** Which groups a stage has. The group stage has whatever the teams were put in. */
function round(fields: Record<string, unknown>): Pick<FixtureInput, 'stage' | 'group'> {
  const stage = oneOf(fields.stage, 'Stage', STAGES);
  if (stage === 'final') return { stage, group: '' };
  if (stage === 'group') return { stage, group: text(fields.group, 'Group', 10) };
  return { stage, group: oneOf(fields.group, 'Group', ['1', '2'] as const) };
}

export function fixtureInput(value: unknown): FixtureInput {
  const fields = object(value, 'Fixture');
  const teamA = whole(fields.teamA, 'First team', 1e9, 1);
  const teamB = whole(fields.teamB, 'Second team', 1e9, 1);
  if (teamA === teamB) fail('Choose two different teams.');
  const startsAt = optional(fields.startsAt, (entry) => text(entry, 'Start time')) ?? null;
  if (startsAt && Number.isNaN(Date.parse(startsAt))) fail('The start time could not be read.');
  return {
    ...round(fields),
    teamA,
    teamB,
    overs: whole(fields.overs, 'Overs', 50, 1),
    startsAt: startsAt && new Date(startsAt).toISOString(),
    streamA: link(fields.streamA),
    streamB: link(fields.streamB),
  };
}

const total = (value: unknown): TotalInput => {
  const fields = object(value, 'Innings');
  return {
    team: text(fields.team, 'Team'),
    runs: whole(fields.runs, 'Runs', 720),
    wickets: whole(fields.wickets, 'Wickets', 10),
    balls: whole(fields.balls, 'Balls', 300),
  };
};

export function adminAction(value: unknown): AdminAction {
  const fields = object(value, 'Action');
  const type = oneOf(fields.type, 'Action', [
    'result',
    'super-over',
    'no-result',
    'confirm',
    'details',
    'release',
  ] as const);
  if (type === 'release') return { type };
  if (type === 'details') {
    const toss = optional(fields.toss, (entry) => object(entry, 'Toss'));
    return {
      type,
      ground: optional(fields.ground, (entry) => text(entry, 'Ground', 60)) ?? null,
      toss: toss
        ? {
            winner: text(toss.winner, 'Toss winner'),
            chose: oneOf(toss.chose, 'Choice', ['bat', 'bowl'] as const),
          }
        : null,
      playerOfMatch:
        optional(fields.playerOfMatch, (entry) => text(entry, 'Player of the match')) ?? null,
    };
  }
  if (type === 'super-over') {
    return { type, winner: optional(fields.winner, (entry) => text(entry, 'Winner')) ?? null };
  }
  if (type === 'result') {
    const [first, second] = list(fields.innings, 'Innings', 2, total);
    return first && second ? { type, innings: [first, second] } : fail('Enter both innings.');
  }
  return { type, value: flag(fields.value, 'Value') };
}
