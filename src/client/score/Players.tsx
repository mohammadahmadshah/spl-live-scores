import type { Crease } from '../../shared/crease';
import { Field } from '../form';

const HOW_OUT = ['Bowled', 'Caught', 'LBW', 'Run out', 'Stumped', 'Hit wicket'];
const PLACES = [
  ['striker', 'Batting'],
  ['partner', 'Other end'],
  ['bowler', 'Bowling'],
] as const;

/** Optional. With the names, the scorecard fills in by itself. */
export function Players({
  crease,
  batting,
  bowling,
  onChange,
}: {
  crease: Crease;
  batting: string[];
  bowling: string[];
  onChange: (crease: Crease) => void;
}) {
  const started = Object.values(crease).some(Boolean);
  return (
    <details className="panel players" open={started || undefined}>
      <summary>
        <h2>Name the players</h2>
      </summary>
      <p className="quiet">
        Not needed for the score. With the names, the scorecard fills in too. The batters change
        ends by themselves.
      </p>
      {PLACES.map(([place, label]) => {
        const squad = place === 'bowler' ? bowling : batting;
        const taken = place === 'striker' ? crease.partner : crease.striker;
        return (
          <Field key={place} label={label}>
            {(id) =>
              squad.length > 0 ? (
                <select
                  id={id}
                  className={started && !crease[place] ? 'missing' : undefined}
                  value={crease[place]}
                  onChange={(event) => onChange({ ...crease, [place]: event.target.value })}
                >
                  <option value="">Choose</option>
                  {squad
                    .filter((name) => place === 'bowler' || name !== taken)
                    .map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                </select>
              ) : (
                <input
                  id={id}
                  maxLength={40}
                  autoComplete="off"
                  className={started && !crease[place] ? 'missing' : undefined}
                  value={crease[place]}
                  onChange={(event) => onChange({ ...crease, [place]: event.target.value })}
                />
              )
            }
          </Field>
        );
      })}
    </details>
  );
}

/** How the wicket fell. Only asked for, never required. */
export function WhoWasOut({
  crease,
  value,
  onChange,
}: {
  crease: Crease;
  value: { howOut?: string; partner?: boolean };
  onChange: (value: { howOut?: string; partner?: boolean }) => void;
}) {
  return (
    <div className="how-out">
      <p className="quiet">How? You can leave this out.</p>
      <div className="pad-extras">
        {HOW_OUT.map((label) => {
          const howOut = label === 'LBW' ? 'lbw' : label.toLowerCase();
          return (
            <button
              key={label}
              type="button"
              aria-pressed={value.howOut === howOut}
              onClick={() => onChange(value.howOut === howOut ? {} : { howOut })}
            >
              {label}
            </button>
          );
        })}
      </div>
      {value.howOut === 'run out' && crease.striker && crease.partner && (
        <div className="pad-extras two-wide">
          {[crease.striker, crease.partner].map((name, i) => (
            <button
              key={name}
              type="button"
              aria-pressed={Boolean(value.partner) === (i === 1)}
              onClick={() => onChange({ ...value, partner: i === 1 })}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
