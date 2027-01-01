import { finishedMatches, type MatchView } from './match';
import { type Standing, standings } from './standings';

export const STAGES = ['group', 'super-8', 'semi-final', 'final'] as const;
export type Stage = (typeof STAGES)[number];

/** Where a match belongs. `group` is a letter, "1" or "2" for later stages, or empty for the final. */
export type Round = { stage: Stage; group: string };

/** The top two go through, from the groups and from the Super 8. */
export const QUALIFYING = 2;
const GROUP_SIZE = 4;

export function roundName({ stage, group }: Round): string {
  if (stage === 'final') return 'Final';
  if (stage === 'semi-final') return `Semi-final ${group}`;
  return stage === 'super-8' ? `Super 8 Group ${group}` : `Group ${group}`;
}

/** How the matches are filtered: by group first, then by stage. */
export function roundFilter({ stage, group }: Round): string {
  if (stage === 'group') return group;
  return stage === 'super-8' ? 'Super 8' : 'Knockouts';
}

export type Table = Round & {
  standings: Standing[];
  /** The teams that are through, best first. Null while a place is still open. */
  through: (string | null)[];
};

export type Tie = {
  name: string;
  /** The team, or what decides who it will be. */
  sides: { team: string | null; from: string }[];
  /** Null until the admin has added the match. */
  match: MatchView | null;
};

function table(round: Round, teams: string[], matches: readonly MatchView[]): Table {
  const finished = finishedMatches(matches);
  const rows = standings(teams, finished);
  const complete =
    teams.length === GROUP_SIZE && finished.length >= (GROUP_SIZE * (GROUP_SIZE - 1)) / 2;
  // Teams that are level on everything are only in some order because the table needs one.
  const level = (a?: Standing, b?: Standing) =>
    a !== undefined && a.points === b?.points && a.netRunRate === b.netRunRate;
  const through = rows
    .slice(0, QUALIFYING)
    .map((row, i) =>
      complete && !level(rows[i - 1], row) && !level(row, rows[i + 1]) ? row.team : null,
    );
  return { ...round, standings: rows, through };
}

type TeamInGroup = { name: string; group: string };

/** Leaves out group matches with a team from another group. They have no table to count in. */
export function countedMatches(teams: readonly TeamInGroup[], matches: readonly MatchView[]) {
  const groups = new Map(teams.map(({ name, group }) => [name, group]));
  return matches.filter(
    (match) =>
      match.stage !== 'group' || match.teams.every((team) => groups.get(team) === match.group),
  );
}

/** Every table and the knockouts, worked out from the matches. */
export function tournament(
  teams: readonly TeamInGroup[],
  matches: readonly MatchView[],
): { tables: Table[]; knockouts: Tie[] } {
  const counted = countedMatches(teams, matches);
  const inRound = ({ stage, group }: Round) =>
    counted.filter((match) => match.stage === stage && match.group === group);

  const groups = [...new Set(teams.map((team) => team.group))].sort().map((group) => {
    const round: Round = { stage: 'group', group };
    const own = teams.filter((team) => team.group === group).map((team) => team.name);
    return table(round, own, inRound(round));
  });
  // The admin puts teams in a Super 8 group by adding their matches.
  const super8 = ['1', '2'].map((group) => {
    const round: Round = { stage: 'super-8', group };
    const own = inRound(round);
    return table(round, [...new Set(own.flatMap((match) => match.teams))], own);
  });

  const tie = (round: Round, sides: Tie['sides']): Tie => {
    const match = inRound(round).at(-1) ?? null;
    return {
      name: roundName(round),
      sides: match ? match.teams.map((team) => ({ team, from: '' })) : sides,
      match,
    };
  };
  const place = (group: number, position: number) => ({
    team: super8[group]?.through[position] ?? null,
    from: `Super 8 Group ${group + 1} ${position === 0 ? 'winner' : 'runner-up'}`,
  });
  const semiFinals = [
    tie({ stage: 'semi-final', group: '1' }, [place(0, 0), place(1, 1)]),
    tie({ stage: 'semi-final', group: '2' }, [place(1, 0), place(0, 1)]),
  ];
  const final = tie(
    { stage: 'final', group: '' },
    semiFinals.map(({ name, match }) => ({
      team: match?.result?.team ?? null,
      from: `Winner of ${name.toLowerCase()}`,
    })),
  );
  return {
    tables: [...super8.filter((entry) => entry.standings.length > 0), ...groups],
    knockouts: [...semiFinals, final],
  };
}
