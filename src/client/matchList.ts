import { closedBecause, type MatchView } from '../shared/match';
import { roundFilter } from '../shared/tournament';

export type Filters = { group: string; team: string };

export const readFilters = (search: string): Filters => {
  const params = new URLSearchParams(search);
  return { group: params.get('group') ?? '', team: params.get('team') ?? '' };
};

export function filterQuery({ group, team }: Filters): string {
  const params = new URLSearchParams();
  if (group) params.set('group', group);
  if (team) params.set('team', team);
  return params.size ? `?${params}` : '';
}

/** Splits the matches the way the home page shows them. */
export function sortMatches(matches: readonly MatchView[], { group, team }: Filters) {
  const shown = matches.filter(
    (match) => (!group || roundFilter(match) === group) && (!team || match.teams.includes(team)),
  );
  return {
    live: shown.filter((match) => match.status !== 'upcoming' && match.status !== 'finished'),
    // Matches with a time come first, in order. The rest keep the fixture order.
    upcoming: shown
      .filter((match) => match.status === 'upcoming')
      .sort((a, b) => (a.startsAt ?? '9999').localeCompare(b.startsAt ?? '9999')),
    finished: shown
      .filter((match) => match.status === 'finished')
      .toReversed()
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
  };
}

/** What a scorer can still change. */
export function matchesToScore(matches: readonly MatchView[]) {
  const open = matches.filter((match) => !closedBecause(match));
  return sortMatches(open, { group: '', team: '' });
}
