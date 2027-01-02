import type { InningsView } from '../shared/match';
import { type BattingEntry, type BowlingEntry, runRate } from '../shared/scoring';
import { dismissal, oversText } from '../shared/text';
import { PlayerLink } from './PlayerLink';

const strikeRate = ({ runs, balls }: BattingEntry) =>
  runs === null || !balls ? '-' : ((runs / balls) * 100).toFixed(1);

const economyText = ({ runs, balls }: BowlingEntry) =>
  (runs === null || balls === null ? null : runRate(runs, balls))?.toFixed(2) ?? '-';

type Short = (name: string) => string;

/** Nothing for a batter whose wicket may have been missed. */
function HowOut({
  batter,
  innings: { card, end },
  bowlers,
  short,
}: {
  batter: BattingEntry;
  innings: InningsView;
  bowlers: string;
  short: Short;
}) {
  if (!batter.out) return !end ? 'batting' : card?.complete ? 'not out' : null;
  return dismissal(batter).map((part) =>
    typeof part === 'string' ? (
      part
    ) : (
      <PlayerLink key={part.player} team={bowlers} name={part.player}>
        {short(part.player)}
      </PlayerLink>
    ),
  );
}

/** Batting and bowling for one innings. */
export function Scorecard({
  innings,
  bowlers,
  short,
}: {
  innings: InningsView;
  bowlers: string;
  /** Shortens the names of the bowling side. */
  short: Short;
}) {
  const { card, team } = innings;
  if (!card) return null;
  return (
    <div className="panel scorecard">
      {!card.complete && (
        <p className="quiet">
          {innings.end
            ? 'Not complete. Some players or balls were not recorded.'
            : 'Fills in as the innings goes on.'}
        </p>
      )}
      {card.batting.length > 0 && (
        <table>
          <caption className="visually-hidden">{team} batting</caption>
          <thead>
            <tr>
              <th scope="col">Batting</th>
              <Head short="R" long="Runs" />
              <Head short="B" long="Balls" />
              <Head short="4s" long="Fours" />
              <Head short="6s" long="Sixes" />
              <Head short="SR" long="Strike rate" />
            </tr>
          </thead>
          <tbody>
            {card.batting.map((batter) => (
              <tr key={batter.name}>
                <th scope="row">
                  <PlayerLink team={team} name={batter.name} />
                  <span className="quiet">
                    <HowOut batter={batter} innings={innings} bowlers={bowlers} short={short} />
                  </span>
                </th>
                <td className="main-figure">{batter.runs ?? '-'}</td>
                <td>{batter.balls ?? '-'}</td>
                <td>{batter.fours ?? '-'}</td>
                <td>{batter.sixes ?? '-'}</td>
                <td>{strikeRate(batter)}</td>
              </tr>
            ))}
            {card.extras !== null && (
              <tr>
                <th scope="row">Extras</th>
                <td className="main-figure">{card.extras}</td>
                <td colSpan={4} />
              </tr>
            )}
          </tbody>
        </table>
      )}
      {card.bowling.length > 0 && (
        <table>
          <caption className="visually-hidden">{bowlers} bowling</caption>
          <thead>
            <tr>
              <th scope="col">{bowlers} bowling</th>
              <Head short="O" long="Overs" />
              <Head short="R" long="Runs" />
              <Head short="W" long="Wickets" />
              <Head short="Econ" long="Runs per over" />
            </tr>
          </thead>
          <tbody>
            {card.bowling.map((bowler) => (
              <tr key={bowler.name}>
                <th scope="row">
                  <PlayerLink team={bowlers} name={bowler.name} />
                </th>
                <td>{oversText(bowler.balls)}</td>
                <td>{bowler.runs ?? '-'}</td>
                <td className="main-figure">{bowler.wickets ?? '-'}</td>
                <td>{economyText(bowler)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const Head = ({ short, long }: { short: string; long: string }) => (
  <th scope="col">
    <abbr title={long}>{short}</abbr>
  </th>
);
