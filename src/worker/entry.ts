/** The one way a score gets in, whoever sends it. */
import type { Change, TeamSide } from '../shared/history';
import type { InningsView, MatchView } from '../shared/match';
import type { InningsEvent, SetEvent } from '../shared/scoring';
import type { ScoreUpdate } from '../shared/updates';
import { ADMIN, type Current, type Store } from './store';

export type Sender =
  | { role: 'admin'; sourceId: null; name: string }
  | { role: 'scorer' | 'reader'; sourceId: number; name: string };

/** Somebody else is scoring, or the match is closed. */
export class Conflict extends Error {}
/** A reading that cannot be right. */
export class Implausible extends Error {}

const sameScore = (a: InningsView, b: SetEvent) =>
  a.runs === b.runs && a.wickets === b.wickets && a.balls === b.balls;

/** An automatic reading may only move the score the way cricket does. */
function checkReading(event: InningsEvent, now: InningsView | undefined) {
  if (event.type !== 'set') return;
  const before = now ?? { runs: 0, wickets: 0, balls: 0, end: null };
  if (before.end) throw new Implausible('This innings has ended.');
  const balls = event.balls - before.balls;
  const runs = event.runs - before.runs;
  const wickets = event.wickets - before.wickets;
  // A few wides or no-balls add runs without adding a ball.
  const possible =
    balls >= 0 && runs >= 0 && wickets >= 0 && runs <= 7 * (balls + 3) && wickets <= balls + 2;
  if (!possible) {
    throw new Implausible(
      `${event.runs}/${event.wickets} cannot follow ${before.runs}/${before.wickets}.`,
    );
  }
}

const sideOf = (view: MatchView, team: string): TeamSide => {
  if (team === view.teams[0]) return 'a';
  if (team === view.teams[1]) return 'b';
  throw new Implausible(`${team} is not in this match.`);
};

const other = (side: TeamSide): TeamSide => (side === 'a' ? 'b' : 'a');

function decide(update: ScoreUpdate, sender: Sender, { view, controller }: Current): Change[] {
  const { event } = update;
  if (view.confirmed && sender.role !== 'admin') {
    throw new Conflict('The result is confirmed, so the score is closed.');
  }
  if (sender.role === 'reader' && controller !== null) {
    throw new Conflict('A person is scoring this match.');
  }
  const mine = sender.sourceId ?? ADMIN;
  if (sender.role !== 'reader' && controller !== null && controller !== mine && !update.takeOver) {
    throw new Conflict('Someone else is scoring this match.');
  }
  if (event.type === 'undo') {
    if (sender.role === 'reader') throw new Conflict('A reader cannot undo.');
    return [{ type: 'undo' }];
  }

  const [first, second] = view.innings;
  const innings = update.innings ?? (second || first?.end ? 2 : 1);
  const now = innings === 1 ? first : second;
  const changes: Change[] = [];
  let team: TeamSide;
  if (now) team = sideOf(view, now.team);
  else if (innings === 2 && first) team = other(sideOf(view, first.team));
  else if (update.team) team = sideOf(view, update.team);
  else throw new Implausible('Say which team is batting.');
  if (update.team && sideOf(view, update.team) !== team) {
    throw new Implausible(`${update.team} are not batting in this innings.`);
  }

  if (sender.role === 'reader') {
    if (innings === 1 && second) throw new Implausible('The first innings has ended.');
    // The bar never shows how the first innings ended. The second one starting says that it did.
    if (innings === 2 && first && !first.end) {
      if (event.type !== 'set' || event.balls > 12) {
        throw new Implausible('The second innings cannot have started yet.');
      }
      const side = sideOf(view, first.team);
      changes.push({ type: 'event', innings: 1, team: side, event: { type: 'end' } });
    }
    checkReading(event, now);
    if (event.type === 'set' && now && sameScore(now, event)) return [];
  }
  changes.push({ type: 'event', innings, team, event });
  return changes;
}

export const enterScore = (store: Store, matchId: number, update: ScoreUpdate, sender: Sender) =>
  store.change(matchId, sender, (current) => decide(update, sender, current), {
    requestId: update.requestId,
    // A person who scores takes the match over, and automatic readings stop.
    takeControl: sender.role !== 'reader',
  });
