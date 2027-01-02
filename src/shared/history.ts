import type { MatchDetails, MatchRecord } from './match';
import type { InningsEvent } from './scoring';

/** One of the two teams, in the order the fixture lists them. Survives a team being renamed. */
export type TeamSide = 'a' | 'b';

/** One entry in a match's history. */
export type Change =
  | { type: 'event'; innings: 1 | 2; team: TeamSide; event: InningsEvent }
  /** Takes back the last event. */
  | { type: 'undo' }
  /** Replaces everything scored so far, for a match entered after it was played. */
  | { type: 'result'; innings: { team: TeamSide; events: InningsEvent[] }[] }
  | { type: 'super-over'; winner: TeamSide | null }
  | { type: 'no-result'; value: boolean }
  | { type: 'confirm'; value: boolean }
  /** Replaces all the details, and leaves the score alone. */
  | (Omit<MatchDetails, 'toss'> & {
      type: 'details';
      toss: { winner: TeamSide; chose: 'bat' | 'bowl' } | null;
    });

export type Fixture = Pick<
  MatchRecord,
  'id' | 'stage' | 'group' | 'teams' | 'overs' | 'streams' | 'startsAt'
> & { squads: [string[], string[]] };

export class HistoryError extends Error {}

/** Whether a change alters the score, and so resets the "last updated" time. */
export const isScore = ({ type }: Change) => type !== 'confirm' && type !== 'details';

/** Replays the history of a match. */
export function replay(fixture: Fixture, changes: readonly Change[]): MatchRecord {
  type Scored = Extract<Change, { type: 'event' }>;
  let events: Scored[] = [];
  let enteredAfter = false;
  /** How many of the events were typed in as final scores. */
  let typedIn = 0;
  let superOverWinner: TeamSide | null = null;
  let noResult = false;
  let confirmed = false;
  let details: MatchDetails | undefined;

  for (const change of changes) {
    // The super over was decided for the scores as they were. A scorecard does not change them.
    const card = change.type === 'event' && change.event.type === 'card';
    if (!card && ['event', 'undo', 'result'].includes(change.type)) superOverWinner = null;
    if (change.type === 'event') events.push(change);
    else if (change.type === 'undo') {
      if (!events.pop()) throw new HistoryError('There is nothing to undo.');
      typedIn = Math.min(typedIn, events.length);
    } else if (change.type === 'result') {
      enteredAfter = true;
      events = change.innings.flatMap(({ team, events: list }, i) =>
        list.map((event) => ({ type: 'event', innings: i === 0 ? 1 : 2, team, event }) as const),
      );
      typedIn = events.length;
    } else if (change.type === 'super-over') superOverWinner = change.winner;
    else if (change.type === 'no-result') noResult = change.value;
    else if (change.type === 'details') {
      const { ground, toss, playerOfMatch } = change;
      details = {
        ground,
        toss: toss && { ...toss, winner: fixture.teams[toss.winner === 'a' ? 0 : 1] },
        playerOfMatch,
      };
    } else confirmed = change.value;
  }

  const name = (side: TeamSide) => fixture.teams[side === 'a' ? 0 : 1];
  const innings = ([1, 2] as const).flatMap((number) => {
    const own = events.filter((event) => event.innings === number);
    const [first] = own;
    if (!first) return [];
    if (own.some((event) => event.team !== first.team)) {
      throw new HistoryError(`${name(first.team)} are batting in this innings.`);
    }
    return [{ team: name(first.team), events: own.map(({ event }) => event) }];
  });
  if (innings.length === 1 && events[0]?.innings === 2) {
    throw new HistoryError('The first innings has not been scored.');
  }
  return {
    ...fixture,
    innings,
    superOverWinner: superOverWinner ? name(superOverWinner) : undefined,
    noResult,
    confirmed,
    details,
    enteredAfter,
    endsTypedIn: typedIn > 0 && typedIn === events.length,
    endsWithCard: events.at(-1)?.event.type === 'card',
  };
}
