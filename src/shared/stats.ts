import { type MatchView, summaryOf } from './match';
import { nameFinder, playerKey } from './players';
import { type BattingEntry, type BowlingEntry, runRate } from './scoring';

export type BattingStats = {
  player: string;
  team: string;
  matches: number;
  innings: number;
  notOuts: number;
  /** Null, like everything below, when it is not known for one of his matches. */
  runs: number | null;
  balls: number | null;
  highest: number | null;
  highestNotOut: boolean;
  /** Null when he has not been out, or a card he is on is not complete. */
  average: number | null;
  strikeRate: number | null;
  fifties: number | null;
  hundreds: number | null;
  fours: number | null;
  sixes: number | null;
};

export type BowlingStats = {
  player: string;
  team: string;
  matches: number;
  /** Null, like everything below, when it is not known for one of his matches. */
  balls: number | null;
  runs: number | null;
  wickets: number | null;
  average: number | null;
  economy: number | null;
  best: { wickets: number; runs: number } | null;
  fiveWickets: number | null;
};

export type PlayerStats = {
  batting: BattingStats[];
  bowling: BowlingStats[];
  /** Matches with a result, confirmed or not. */
  matches: number;
  /** How many of those have at least one player's figures. */
  withCards: number;
  /** How many have both scorecards complete. */
  complete: number;
};

const plus = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);

/** 1 or 0 to count with, or null when the value is not known. */
const counts = (value: number | null, test: (value: number) => boolean) =>
  value === null ? null : Number(test(value));

type Best = { wickets: number; runs: number };
function bestOf(old: Best | null, { wickets, runs }: BowlingEntry): Best | null {
  if (!old || wickets === null || runs === null) return null;
  const better = wickets > old.wickets || (wickets === old.wickets && runs < old.runs);
  return better ? { wickets, runs } : old;
}

/** Whether a match adds anything to the stats. */
export const hasFigures = ({ result, innings }: MatchView) =>
  result !== null &&
  innings.some(({ card }) => card && card.batting.length + card.bowling.length > 0);

/** Adds up the scorecards of finished matches. Nobody enters statistics separately. */
export function playerStats(matches: readonly MatchView[]): PlayerStats {
  const batting = new Map<string, BattingStats & { uncertain: boolean }>();
  const bowling = new Map<string, BowlingStats>();
  const played = matches.filter((match) => match.result);
  let withCards = 0;
  let complete = 0;

  for (const match of played) {
    const { innings, teams } = match;
    const cards = innings.map((entry) => entry.card);
    if (hasFigures(match)) withCards++;
    if (cards.length === 2 && cards.every((card) => card?.complete)) complete++;

    for (const { team, card } of innings) {
      if (!card) continue;
      for (const entry of card.batting) {
        const key = `${team} ${playerKey(entry.name)}`;
        const old = batting.get(key) ?? {
          player: entry.name,
          team,
          matches: 0,
          innings: 0,
          notOuts: 0,
          runs: 0,
          balls: 0,
          highest: 0,
          highestNotOut: false,
          average: null,
          strikeRate: null,
          fifties: 0,
          hundreds: 0,
          fours: 0,
          sixes: 0,
          uncertain: false,
        };
        // A higher score wins, and so does the same score without being out.
        const [highest, runs] = [old.highest, entry.runs];
        // Without a complete card, nobody knows that he was not out.
        const notOut = !entry.out && card.complete;
        const known = highest !== null && runs !== null;
        const better = known && (!old.innings || runs > highest || (runs === highest && notOut));
        batting.set(key, {
          ...old,
          matches: old.matches + 1,
          innings: old.innings + 1,
          notOuts: old.notOuts + (entry.out ? 0 : 1),
          runs: plus(old.runs, entry.runs),
          balls: plus(old.balls, entry.balls),
          highest: known ? (better ? runs : highest) : null,
          highestNotOut: known && (better ? notOut : old.highestNotOut),
          fifties: plus(
            old.fifties,
            counts(entry.runs, (runs) => runs >= 50 && runs < 100),
          ),
          hundreds: plus(
            old.hundreds,
            counts(entry.runs, (runs) => runs >= 100),
          ),
          fours: plus(old.fours, entry.fours),
          sixes: plus(old.sixes, entry.sixes),
          uncertain: old.uncertain || !card.complete,
        });
      }
      const fielding = team === teams[0] ? teams[1] : teams[0];
      for (const entry of card.bowling) {
        const key = `${fielding} ${playerKey(entry.name)}`;
        const old = bowling.get(key) ?? {
          player: entry.name,
          team: fielding,
          matches: 0,
          balls: 0,
          runs: 0,
          wickets: 0,
          average: null,
          economy: null,
          best: { wickets: 0, runs: Number.POSITIVE_INFINITY },
          fiveWickets: 0,
        };
        bowling.set(key, {
          ...old,
          matches: old.matches + 1,
          balls: plus(old.balls, entry.balls),
          runs: plus(old.runs, entry.runs),
          wickets: plus(old.wickets, entry.wickets),
          best: bestOf(old.best, entry),
          fiveWickets: plus(
            old.fiveWickets,
            counts(entry.wickets, (wickets) => wickets >= 5),
          ),
        });
      }
    }
  }

  return {
    batting: [...batting.values()].map(({ uncertain, ...stats }) => {
      const outs = stats.innings - stats.notOuts;
      return {
        ...stats,
        // Without a complete card, "not out" may only mean that nobody saw the wicket.
        average: uncertain || stats.runs === null || outs === 0 ? null : stats.runs / outs,
        strikeRate: stats.runs === null || !stats.balls ? null : (stats.runs / stats.balls) * 100,
      };
    }),
    bowling: [...bowling.values()].map((stats) => ({
      ...stats,
      average: stats.runs === null || !stats.wickets ? null : stats.runs / stats.wickets,
      economy:
        stats.runs === null || stats.balls === null ? null : runRate(stats.runs, stats.balls),
    })),
    matches: played.length,
    withCards,
    complete,
  };
}

export type Fielding = { catches: number; stumpings: number; runOuts: number };
export type PlayerMatch = {
  match: MatchView;
  batting: BattingEntry | null;
  /** False as well when the card is not complete, because then nobody can tell. */
  notOut: boolean;
  bowling: BowlingEntry | null;
  fielding: Fielding;
};
export type PlayerPage = {
  name: string;
  team: string;
  batting: BattingStats | null;
  bowling: BowlingStats | null;
  fielding: Fielding;
  /** Newest first. */
  matches: PlayerMatch[];
};

/** One player's finished matches. Null for a name that is in no squad and on no card. */
export function playerPage(
  team: { name: string; squad: string[] },
  player: string,
  views: readonly MatchView[],
): PlayerPage | null {
  const key = playerKey(player);
  const isHim = ({ name }: { name?: string }) => name !== undefined && playerKey(name) === key;
  const played = views.filter((view) => view.result && view.teams.includes(team.name));
  const matches = played.flatMap((match): PlayerMatch[] => {
    const cards = (own: boolean) =>
      match.innings.filter((entry) => (entry.team === team.name) === own).map(({ card }) => card);
    const batting = cards(true).flatMap((card) => card?.batting.find(isHim) ?? [])[0] ?? null;
    const bowling = cards(false).flatMap((card) => card?.bowling.find(isHim) ?? [])[0] ?? null;
    const helped = cards(false)
      .flatMap((card) => card?.batting ?? [])
      .filter(({ out, fielder }) => out && isHim({ name: fielder }));
    const count = (how: string) => helped.filter(({ howOut }) => howOut === how).length;
    if (!batting && !bowling && helped.length === 0) return [];
    const fielding = {
      catches: count('caught'),
      stumpings: count('stumped'),
      runOuts: count('run out'),
    };
    const notOut = batting?.out === false && cards(true).every((card) => card?.complete);
    return [{ match, batting, notOut, bowling, fielding }];
  });
  const seen = matches.flatMap(({ batting, bowling }) => batting?.name ?? bowling?.name ?? []);
  if (matches.length === 0 && !team.squad.some((name) => playerKey(name) === key)) return null;
  const mine = (row: { player: string; team: string }) =>
    row.team === team.name && playerKey(row.player) === key;
  const stats = playerStats(played);
  const sum = (kind: keyof Fielding) =>
    matches.reduce((total, { fielding }) => total + fielding[kind], 0);
  return {
    name: nameFinder([...seen, ...team.squad])(player),
    team: team.name,
    batting: stats.batting.find(mine) ?? null,
    bowling: stats.bowling.find(mine) ?? null,
    fielding: { catches: sum('catches'), stumpings: sum('stumpings'), runOuts: sum('runOuts') },
    matches: matches
      .map((entry) => ({ ...entry, match: summaryOf(entry.match) }))
      .toSorted((a, b) => (b.match.updatedAt ?? '').localeCompare(a.match.updatedAt ?? '')),
  };
}

/** Best first, with unknown values always last. */
export function sortBy<T>(rows: readonly T[], value: (row: T) => number | null, ascending = false) {
  return rows.toSorted((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return ascending ? x - y : y - x;
  });
}
