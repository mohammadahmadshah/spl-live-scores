/** The one way a score gets in, whoever sends it. */
import type { Change, TeamSide } from '../shared/history';
import { closedBecause, type InningsView, type MatchRecord, type MatchView } from '../shared/match';
import {
  applyEvent,
  DISMISSALS,
  emptyInnings,
  formatOvers,
  type InningsEvent,
  possibleDismissals,
  type SetEvent,
} from '../shared/scoring';
import type { ScoreUpdate } from '../shared/updates';
import { ADMIN, type Current, type Store } from './store';

export type Sender =
  | { role: 'admin'; sourceId: null; name: string }
  | { role: 'scorer' | 'reader'; sourceId: number; name: string };

/** Somebody else is scoring, or the match is closed. */
export class Conflict extends Error {}
/** Quicker than anyone gets through a ball. */
const SECONDS_PER_BALL = 10;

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

/** A typed in scorecard has to agree with the score it belongs to. */
function checkCard(event: InningsEvent, now: InningsView | undefined) {
  if (event.type !== 'card') return;
  if (!now) throw new Implausible('Enter the score of this innings first.');
  const { batting, bowling, complete } = event;
  const sum = (values: (number | null)[]) =>
    values.reduce<number>((total, value) => total + (value ?? 0), 0);
  const runs = sum(batting.map((entry) => entry.runs));
  const out = batting.filter((entry) => entry.out).length;
  const wickets = sum(bowling.map((entry) => entry.wickets));
  const conceded = sum(bowling.map((entry) => entry.runs));
  const balls = sum(bowling.map((entry) => entry.balls));
  if (runs > now.runs)
    throw new Implausible(`The batters have ${runs} runs, but the score is ${now.runs}.`);
  if (out > now.wickets)
    throw new Implausible(`The card shows ${out} out, but the score has ${now.wickets} wickets.`);
  if (wickets > now.wickets)
    throw new Implausible(`The bowlers have ${wickets} wickets, but the score has ${now.wickets}.`);
  if (conceded > now.runs)
    throw new Implausible(`The bowlers gave away ${conceded} runs, but the score is ${now.runs}.`);
  const wrongOvers = `The bowlers have ${formatOvers(balls)} overs, but ${formatOvers(now.balls)} were bowled.`;
  // The very last ball of an innings is sometimes not in the score.
  if (balls > now.balls + 1) throw new Implausible(wrongOvers);
  if (!complete) return;

  const unfinished = (problem: string) =>
    new Implausible(
      `${problem} If that is not known, untick “Every batter and bowler is here” and save again.`,
    );
  const gaps = [
    ...batting.flatMap(({ name, ...entry }) => [
      entry.runs === null && `${name} has no runs.`,
      entry.balls === null && `${name} has no balls.`,
    ]),
    ...bowling.flatMap(({ name, ...entry }) => [
      entry.balls === null && `${name} has no overs.`,
      entry.runs === null && `${name} has no runs.`,
      entry.wickets === null && `${name} has no wickets.`,
    ]),
  ];
  const gap = gaps.find((entry) => entry !== false);
  if (gap) throw unfinished(gap);
  if (out < now.wickets) {
    throw unfinished(`The score has ${now.wickets} wickets, but the card shows ${out} out.`);
  }
  if (balls < now.balls - 1) throw unfinished(wrongOvers);
}

/** Nobody can be bowled on a free hit, or caught off a wide. */
function checkWicket(event: InningsEvent, now: InningsView | undefined) {
  if (event.type !== 'ball' || !event.wicket) return;
  const freeHit = now?.freeHit ?? false;
  const how = DISMISSALS.find((dismissal) => dismissal === event.howOut?.toLowerCase());
  const possible = possibleDismissals(event.extra, freeHit);
  if (how && possible.includes(how)) return;
  const ball = freeHit ? 'a free hit' : event.extra === 'no-ball' ? 'a no-ball' : null;
  if (ball && /^(run out|obstruct|hit (the )?ball twice)/i.test(event.howOut ?? '')) return;
  if (ball) throw new Implausible(`On ${ball} the batter can only be run out.`);
  if (how) throw new Implausible(`A batter cannot be out ${how} on a ${event.extra}.`);
}

/** A lower first innings can mean that the chase was won before its last balls. */
function checkChase(event: InningsEvent, { innings, overs }: MatchRecord, view: MatchView) {
  const [first, second] = view.innings;
  if (event.type !== 'set' || !first || !second) return;
  let state = emptyInnings();
  for (const next of innings[1]?.events ?? []) {
    if (next.type === 'ball' && state.end === 'target-reached') {
      throw new Implausible(
        `${second.team} were already past ${event.runs} when more balls were scored. Undo those balls first, then correct ${first.team}.`,
      );
    }
    state = applyEvent(state, next, { overs, target: event.runs + 1 });
  }
}

const sideOf = (view: MatchView, team: string): TeamSide => {
  if (team === view.teams[0]) return 'a';
  if (team === view.teams[1]) return 'b';
  throw new Implausible(`${team} is not in this match.`);
};

const other = (side: TeamSide): TeamSide => (side === 'a' ? 'b' : 'a');

function decide(
  update: ScoreUpdate,
  sender: Sender,
  { record, view, controller }: Current,
): Change[] {
  const { event } = update;
  const closed = closedBecause(view);
  if (closed && sender.role !== 'admin') throw new Conflict(closed);
  if (sender.role === 'reader' && controller !== null) {
    throw new Conflict('A person is scoring this match.');
  }
  const mine = sender.sourceId ?? ADMIN;
  if (sender.role !== 'reader' && controller !== null && controller !== mine && !update.takeOver) {
    throw new Conflict('Someone else is scoring this match.');
  }
  if (event.type === 'take-over') {
    if (sender.role === 'reader') throw new Conflict('A reader cannot take over.');
    return [];
  }
  if (event.type === 'undo') {
    if (sender.role === 'reader') throw new Conflict('A reader cannot undo.');
    if (record.endsTypedIn) {
      throw new Implausible(
        'The final scores were typed in, so there is no last ball to take back. Set the score instead.',
      );
    }
    if (record.endsWithCard) {
      throw new Implausible(
        'A scorecard was typed in after the last ball, and undo would delete it. Set the score instead.',
      );
    }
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

  checkCard(event, now);
  checkWicket(event, now);
  if (innings === 1 && second) checkChase(event, record, view);
  if (sender.role === 'reader') {
    if (innings === 1 && second) throw new Implausible('The first innings has ended.');
    // The bar never shows how the first innings ended. The second one starting says that it did.
    // Past its first overs, the other team has to be named, the score has to have gone back, and
    // there has to have been time to bowl it.
    if (innings === 2 && first && !first.end) {
      const since = view.secondsSinceUpdate ?? 0;
      const possible =
        event.type === 'set' &&
        (event.balls <= 12 ||
          (update.team !== undefined &&
            event.balls < first.balls &&
            event.runs < first.runs &&
            since >= event.balls * SECONDS_PER_BALL));
      if (!possible) {
        throw new Implausible('The second innings cannot have started yet.');
      }
      const side = sideOf(view, first.team);
      changes.push({
        type: 'event',
        innings: 1,
        team: side,
        event: { type: 'end', assumed: true },
      });
    }
    checkReading(event, now);
    if (event.type === 'set' && now && sameScore(now, event)) return [];
    if (event.type === 'end') event.assumed = true;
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
