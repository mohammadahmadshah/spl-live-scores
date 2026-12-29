import type { MatchView } from './match';
import type { Standing } from './standings';
import type { PlayerStats } from './stats';

/** What the API returns. The site and the API share these types. */
export type MatchesResponse = { sample: boolean; matches: MatchView[] };
export type MatchResponse = { sample: boolean; match: MatchView };
export type TablesResponse = {
  sample: boolean;
  tables: { group: string; standings: Standing[] }[];
};
export type StatsResponse = { sample: boolean; stats: PlayerStats };
