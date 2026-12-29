import { BALLS_PER_OVER, MAX_WICKETS, matchResult, type Side, type Total } from './scoring';

export type FinishedMatch = {
  /** The side that batted first, and the side that chased. */
  first: string;
  second: string;
  overs: number;
} & (
  | { outcome: 'completed'; totals: [Total, Total]; superOverWinner?: Side }
  | { outcome: 'no-result' }
);

export type PointsRules = { win: number; noResult: number };

/** There are no ties: a super over decides them. SPL has not confirmed the no result points. */
export const DEFAULT_POINTS: PointsRules = { win: 2, noResult: 1 };

export type Standing = {
  team: string;
  played: number;
  won: number;
  lost: number;
  noResult: number;
  points: number;
  /** Null until the team has a completed match. */
  netRunRate: number | null;
};

/** A side that is all out counts as having faced its full overs. */
const ballsForRate = (total: Total, overs: number) =>
  total.wickets >= MAX_WICKETS ? overs * BALLS_PER_OVER : total.balls;

/** Ranked by points, then net run rate, then name. */
export function standings(
  teams: readonly string[],
  matches: readonly FinishedMatch[],
  points: PointsRules = DEFAULT_POINTS,
): Standing[] {
  const rows = new Map(
    teams.map((team) => [
      team,
      {
        team,
        won: 0,
        lost: 0,
        noResult: 0,
        runsFor: 0,
        ballsFor: 0,
        runsAgainst: 0,
        ballsAgainst: 0,
      },
    ]),
  );
  const rowFor = (team: string) => {
    const row = rows.get(team);
    if (!row) throw new Error(`${team} is not in this table.`);
    return row;
  };

  for (const match of matches) {
    const first = rowFor(match.first);
    const second = rowFor(match.second);
    if (match.outcome === 'no-result') {
      first.noResult++;
      second.noResult++;
      continue;
    }

    const [a, b] = match.totals;
    const result = matchResult(a, b, match.overs, match.superOverWinner);
    if (!result) throw new Error(`${match.first} v ${match.second} still needs a super over.`);
    const [winner, loser] = result.winner === 'first' ? [first, second] : [second, first];
    winner.won++;
    loser.lost++;

    // Super over runs are not in the totals, so they never reach the net run rate.
    const aBalls = ballsForRate(a, match.overs);
    const bBalls = ballsForRate(b, match.overs);
    first.runsFor += a.runs;
    first.ballsFor += aBalls;
    first.runsAgainst += b.runs;
    first.ballsAgainst += bBalls;
    second.runsFor += b.runs;
    second.ballsFor += bBalls;
    second.runsAgainst += a.runs;
    second.ballsAgainst += aBalls;
  }

  return [...rows.values()]
    .map((row): Standing => {
      const { team, won, lost, noResult } = row;
      return {
        team,
        played: won + lost + noResult,
        won,
        lost,
        noResult,
        points: won * points.win + noResult * points.noResult,
        netRunRate:
          row.ballsFor && row.ballsAgainst
            ? BALLS_PER_OVER * (row.runsFor / row.ballsFor - row.runsAgainst / row.ballsAgainst)
            : null,
      };
    })
    .sort(
      (a, b) =>
        b.points - a.points ||
        (b.netRunRate ?? 0) - (a.netRunRate ?? 0) ||
        a.team.localeCompare(b.team),
    );
}

/** "+1.071", "-0.250" or "0.000". */
export function formatNetRunRate(rate: number | null): string {
  if (rate === null) return '-';
  const text = Math.abs(rate).toFixed(3);
  if (Number(text) === 0) return text;
  return `${rate > 0 ? '+' : '-'}${text}`;
}
