import type { MatchView } from './match';
import { playerKey } from './players';
import { runRate } from './scoring';

export type BattingStats = {
  player: string;
  team: string;
  matches: number;
  innings: number;
  notOuts: number;
  runs: number;
  balls: number;
  highest: number;
  highestNotOut: boolean;
  /** Null when he has not been out, or a card he is on is not complete. */
  average: number | null;
  strikeRate: number | null;
  fifties: number;
  hundreds: number;
  /** Null when not every ball was seen. */
  fours: number | null;
  sixes: number | null;
};

export type BowlingStats = {
  player: string;
  team: string;
  matches: number;
  /** Null when the overs of one of his matches are not known. */
  balls: number | null;
  runs: number;
  wickets: number;
  average: number | null;
  economy: number | null;
  best: { wickets: number; runs: number };
  fiveWickets: number;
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
        const better =
          entry.runs > old.highest || (entry.runs === old.highest && !entry.out) || !old.innings;
        batting.set(key, {
          ...old,
          matches: old.matches + 1,
          innings: old.innings + 1,
          notOuts: old.notOuts + (entry.out ? 0 : 1),
          runs: old.runs + entry.runs,
          balls: old.balls + entry.balls,
          highest: better ? entry.runs : old.highest,
          highestNotOut: better ? !entry.out : old.highestNotOut,
          fifties: old.fifties + (entry.runs >= 50 && entry.runs < 100 ? 1 : 0),
          hundreds: old.hundreds + (entry.runs >= 100 ? 1 : 0),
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
        const better =
          entry.wickets > old.best.wickets ||
          (entry.wickets === old.best.wickets && entry.runs < old.best.runs);
        bowling.set(key, {
          ...old,
          matches: old.matches + 1,
          balls: plus(old.balls, entry.balls),
          runs: old.runs + entry.runs,
          wickets: old.wickets + entry.wickets,
          best: better ? { wickets: entry.wickets, runs: entry.runs } : old.best,
          fiveWickets: old.fiveWickets + (entry.wickets >= 5 ? 1 : 0),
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
        average: uncertain || outs === 0 ? null : stats.runs / outs,
        strikeRate: stats.balls === 0 ? null : (stats.runs / stats.balls) * 100,
      };
    }),
    bowling: [...bowling.values()].map((stats) => ({
      ...stats,
      average: stats.wickets === 0 ? null : stats.runs / stats.wickets,
      economy: stats.balls === null ? null : runRate(stats.runs, stats.balls),
    })),
    matches: played.length,
    withCards,
    complete,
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
