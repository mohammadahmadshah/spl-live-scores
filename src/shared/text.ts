import { finishedMatches, type InningsView, type MatchView, tossFits } from './match';
import { playerKey } from './players';
import { type BallEvent, type BattingEntry, formatOvers, isLegal } from './scoring';
import { standings } from './standings';
import { roundName } from './tournament';

/** Wording shared by the pages and the link previews. */

export const countText = (value: number, one: string, many = `${one}s`) =>
  `${value} ${value === 1 ? one : many}`;
const count = countText;

export const scoreText = ({ runs, wickets }: { runs: number; wickets: number }) =>
  wickets === 10 ? `${runs} all out` : `${runs}/${wickets}`;

/** A bowler's overs: "4", "3.2", or "-" when they are not known. */
export const oversText = (balls: number | null) =>
  balls === null ? '-' : formatOvers(balls).replace('.0', '');

/** What goes in the ball strip: "4", "W", "2Wd", "1Lb". */
export function ballText({ runs, extra, wicket }: BallEvent): string {
  const labels = { wide: 'Wd', 'no-ball': 'Nb', bye: 'B', 'leg-bye': 'Lb' };
  const out = wicket ? 'W' : '';
  if (!extra) return wicket ? (runs ? `${runs}W` : 'W') : String(runs);
  const total = extra === 'wide' || extra === 'no-ball' ? runs + 1 : runs;
  return `${total > 1 || extra === 'bye' || extra === 'leg-bye' ? total : ''}${labels[extra]}${out}`;
}

export function overText(balls: readonly BallEvent[]) {
  const runs = balls.reduce((sum, ball) => sum + ball.runs + (isLegal(ball) ? 0 : 1), 0);
  const wickets = balls.filter((ball) => ball.wicket).length;
  return count(runs, 'run') + (wickets ? `, ${count(wickets, 'wicket')}` : '');
}

/**
 * How a batter was out, the way a scorecard says it: "c Gully b Yorker". Players are apart from the
 * words, so a page can link them.
 */
export function dismissal({
  howOut,
  bowler,
  fielder,
}: Pick<BattingEntry, 'howOut' | 'bowler' | 'fielder'>): (string | { player: string })[] {
  const by = bowler ? [' b ', { player: bowler }] : [];
  switch (howOut?.toLowerCase()) {
    case 'bowled':
      return bowler ? ['b ', { player: bowler }] : ['bowled'];
    case 'caught':
      if (!fielder) return ['caught', ...by];
      return bowler && playerKey(fielder) === playerKey(bowler)
        ? ['c & b ', { player: bowler }]
        : ['c ', { player: fielder }, ...by];
    case 'stumped':
      return fielder ? ['st ', { player: fielder }, ...by] : ['stumped', ...by];
    case 'lbw':
    case 'hit wicket':
      return [howOut ?? '', ...by];
    case 'run out':
      return fielder ? ['run out (', { player: fielder }, ')'] : ['run out'];
    default:
      return [howOut ?? 'out'];
  }
}

export function ageText(seconds: number): string {
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds} seconds ago`;
  if (seconds < 3600) return `${count(Math.floor(seconds / 60), 'minute')} ago`;
  if (seconds < 86400) return `${count(Math.floor(seconds / 3600), 'hour')} ago`;
  return `${count(Math.floor(seconds / 86400), 'day')} ago`;
}

export const opponentOf = ({ teams: [a, b] }: MatchView, team: string) => (team === a ? b : a);

/** One line that says where the match stands. Null when the score alone says it. */
export function situationText(match: MatchView): string | null {
  const [first, second] = match.innings;
  if (match.noResult) return 'No result';
  if (match.result) {
    const { team } = match.result;
    if ('bySuperOver' in match.result) return `${team} won the super over`;
    return 'byRuns' in match.result
      ? `${team} won by ${count(match.result.byRuns, 'run')}`
      : `${team} won by ${count(match.result.byWickets, 'wicket')}${match.result.ballsLeft > 0 ? ` with ${count(match.result.ballsLeft, 'ball')} left` : ''}`;
  }
  if (match.status === 'finished') return 'The final score was not seen';
  if (match.status === 'super-over') return 'Scores level. A super over decides it.';
  if (match.status === 'innings-break' && first && match.target !== null) {
    const rate = (match.target / match.overs).toFixed(2);
    return `${opponentOf(match, first.team)} need ${match.target} to win, at ${rate} an over`;
  }
  if (match.chase && second) {
    const { runs, balls } = match.chase;
    return `${second.team} need ${count(runs, 'run')} from ${count(balls, 'ball')}`;
  }
  return null;
}

/** What the match details list under the scorecards. Leaves out what is not known or cannot be right. */
export function detailRows(match: MatchView): [label: string, text: string][] {
  const { details, stage } = match;
  const { ground, toss, playerOfMatch } = details ?? {};
  const finished = finishedMatches([match]);
  const inTable = (stage === 'group' || stage === 'super-8') && finished.length > 0;
  const points = inTable
    ? standings(match.teams, finished).map((row) => `${row.team} ${row.points}`)
    : [];
  const rows: [string, string | null | undefined | false][] = [
    ['Ground', ground],
    ['Toss', toss && tossFits(match) && `${toss.winner}, chose to ${toss.chose} first`],
    ['Tournament', `SPL T20 World Cup, ${roundName(match)}`],
    ['Player of the match', playerOfMatch],
    ['Overs', `${match.overs} a side`],
    ['Points', points.join(', ')],
  ];
  return rows.flatMap(([label, text]) => (text ? [[label, text]] : []));
}

/** Title and description for a shared link. */
export function shareText(match: MatchView): { title: string; description: string } {
  const [a, b] = match.teams;
  const scores = match.innings
    .map((innings) => `${innings.team} ${scoreText(innings)} (${formatOvers(innings.balls)})`)
    .join(', ');
  return {
    title: scores || `${a} v ${b}`,
    description: [`${roundName(match)}: ${a} v ${b}`, situationText(match)]
      .filter(Boolean)
      .join('. '),
  };
}

export const overAt = (innings: InningsView | undefined, number: number) =>
  innings?.overs.find((over) => over.number === number);

/** Heads the chart of runs in each over. Compares the sides only during the chase. */
export function comparisonText(
  { status }: Pick<MatchView, 'status'>,
  first: InningsView,
  second: InningsView | undefined,
) {
  const last = second?.overs.at(-1);
  const then = last && overAt(first, last.number);
  if (!second || status !== 'live' || !last || !then)
    return { title: 'Runs in each over', detail: null };
  const lead = last.total.runs - then.total.runs;
  const [ahead, behind] = lead > 0 ? [second.team, first.team] : [first.team, second.team];
  const at = ({ total }: typeof last) => `${total.runs}/${total.wickets}`;
  return {
    title:
      lead === 0
        ? 'Level on runs at this stage'
        : `${ahead} are ${count(Math.abs(lead), 'run')} ahead of ${behind} at this stage`,
    detail: `After ${count(last.number, 'over')}: ${second.team} ${at(last)}, ${first.team} ${at(then)}`,
  };
}
