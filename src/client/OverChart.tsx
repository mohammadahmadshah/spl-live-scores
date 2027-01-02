import type { CSSProperties } from 'react';
import type { InningsView, MatchView } from '../shared/match';
import { comparisonText, countText, overAt } from '../shared/text';
import { teamColour } from './teams';

/** Runs in each over, with the two innings side by side. Hidden when no over is known. */
export function OverChart({ match }: { match: MatchView }) {
  const [first, second] = match.innings.filter((innings) => innings.overs.length > 0);
  if (!first) return null;

  const { title, detail } = comparisonText(match, first, second);
  const most = Math.max(15, ...match.innings.flatMap((i) => i.overs.map((over) => over.runs)));
  // The side batting now gets its full colour. The other is paler.
  const batting = second ?? first;
  const colour = (innings: InningsView) =>
    innings === batting
      ? teamColour(innings.team)
      : `color-mix(in srgb, ${teamColour(innings.team)} 40%, white)`;
  const shown = second ? [first, second] : [first];

  return (
    <section className="panel chart">
      <div>
        <h2>{title}</h2>
        {detail && <p className="quiet">{detail}</p>}
      </div>
      <ul className="legend">
        {shown.map((innings) => (
          <li key={innings.team}>
            <span className="swatch" style={{ background: colour(innings) }} />
            {innings.team}
          </li>
        ))}
        <li>
          <span className="wicket-dot" />
          Wicket
        </li>
      </ul>
      <ol className="overs" style={{ '--overs': match.overs } as CSSProperties}>
        {Array.from({ length: match.overs }, (_, i) => i + 1).map((number) => {
          return (
            <li key={number}>
              <span className="visually-hidden">
                {`Over ${number}: `}
                {shown
                  .map((innings) => {
                    const over = overAt(innings, number);
                    return `${innings.team} ${over ? `${countText(over.runs, 'run')}, ${countText(over.wickets, 'wicket')}` : 'not known'}`;
                  })
                  .join('; ')}
              </span>
              <span className="bars" aria-hidden="true">
                {shown.map((innings) => {
                  const over = overAt(innings, number);
                  const height = over ? `${(over.runs / most) * 100}%` : 0;
                  return (
                    <span key={innings.team} className="bar-side">
                      {Array.from({ length: over?.wickets ?? 0 }, (_, i) => (
                        <span key={i} className="wicket-dot" />
                      ))}
                      <span style={{ height, background: colour(innings) }} />
                    </span>
                  );
                })}
              </span>
              <span className="over-label" aria-hidden="true">
                {number === 1 || number % 5 === 0 ? number : ''}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
