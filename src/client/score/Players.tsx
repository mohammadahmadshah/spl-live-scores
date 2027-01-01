import { useState } from 'react';
import type { Crease } from '../../shared/crease';
import type { Dismissal } from '../../shared/scoring';
import { Field } from '../form';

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

/** How the wicket fell. Everything but a run out is saved with one more tap. */
export function WicketPad({
  crease,
  possible,
  onSave,
  onCancel,
}: {
  crease: Crease;
  possible: readonly Dismissal[];
  onSave: (wicket: { howOut?: Dismissal; partner?: boolean; runs: number }) => void;
  onCancel: () => void;
}) {
  // Nothing to choose from: only a run out is possible.
  const [runOut, setRunOut] = useState(possible.length === 1);
  const [partner, setPartner] = useState(false);
  const cancel = (
    <button type="button" className="pad-cancel" onClick={onCancel}>
      Not a wicket
    </button>
  );
  if (!runOut) {
    return (
      <>
        <h2>Wicket. How was the batter out?</h2>
        <div className="pad-how">
          {possible.map((howOut) => (
            <button
              key={howOut}
              type="button"
              onClick={() => (howOut === 'run out' ? setRunOut(true) : onSave({ howOut, runs: 0 }))}
            >
              {howOut === 'lbw' ? 'LBW' : howOut[0]?.toUpperCase() + howOut.slice(1)}
            </button>
          ))}
          <button type="button" onClick={() => onSave({ runs: 0 })}>
            Not sure
          </button>
        </div>
        {cancel}
      </>
    );
  }
  return (
    <>
      <h2>Run out. How many runs were completed?</h2>
      {(crease.striker || crease.partner) && (
        <div className="pad-how two-wide">
          {[crease.striker || 'Batter facing', crease.partner || 'Other batter'].map((name, i) => (
            <button
              key={name}
              type="button"
              aria-pressed={partner === (i === 1)}
              onClick={() => setPartner(i === 1)}
            >
              {name} out
            </button>
          ))}
        </div>
      )}
      <div className="pad-how four-wide">
        {[0, 1, 2, 3].map((runs) => (
          <button
            key={runs}
            type="button"
            className="pad-run"
            onClick={() => onSave({ howOut: 'run out', partner, runs })}
          >
            {runs}
          </button>
        ))}
      </div>
      {cancel}
    </>
  );
}
