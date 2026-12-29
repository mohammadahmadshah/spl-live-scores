import type { MatchRecord } from '../shared/match';

export type Team = { name: string; group: string };

/** Where matches come from. The sample store is the only one until storage is chosen (#3). */
export type MatchStore = {
  /** True when nothing in the store is real. The site says so on every page. */
  sample: boolean;
  teams(): Promise<Team[]>;
  matches(): Promise<MatchRecord[]>;
  match(id: string): Promise<MatchRecord | undefined>;
};
