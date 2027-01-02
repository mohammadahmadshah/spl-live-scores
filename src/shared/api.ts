import type { MatchName, MatchView } from './match';
import type { PlayerPage, PlayerStats } from './stats';
import type { Table, Tie } from './tournament';

/** What the API returns. The site and the API share these types. */
export type MatchesResponse = { sample: boolean; matches: MatchView[] };
export type MatchResponse = {
  sample: boolean;
  match: MatchView;
  /** Full names, in the order of the match's teams. */
  squads: [string[], string[]];
};
export type PlayerResponse = { sample: boolean; player: PlayerPage; unconfirmed: MatchName[] };
export type TablesResponse = {
  sample: boolean;
  tables: Table[];
  /** The semi-finals and the final. */
  knockouts: Tie[];
  /** Results that are counted but that no admin has checked. */
  unconfirmed: MatchName[];
};
export type StatsResponse = {
  sample: boolean;
  stats: PlayerStats;
  unconfirmed: MatchName[];
};
