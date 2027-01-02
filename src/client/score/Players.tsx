import { type ReactNode, useState } from 'react';
import { type Crease, isNamed, type Place } from '../../shared/crease';
import type { Dismissal } from '../../shared/scoring';
import { Field, Form } from '../form';

const PLACES = [
  ['striker', 'Batting'],
  ['partner', 'Other end'],
  ['bowler', 'Bowling'],
] as const;

type Props = {
  crease: Crease;
  batting: string[];
  bowling: string[];
  onChange: (crease: Crease) => void;
};

/** Before the first ball, or when joining later. Leaving it out costs nothing but the scorecard. */
export function Openers({
  late,
  onStart,
  onSkip,
  children,
  ...props
}: Props & { late: boolean; onStart: () => void; onSkip: () => void; children?: ReactNode }) {
  return (
    <section className="panel players">
      <h2>{late ? 'Who is playing now?' : 'Who starts?'}</h2>
      <p className="quiet">
        With the names, the scorecard fills in by itself. You are asked again when a new batter or
        bowler comes on.
      </p>
      <Names {...props} />
      <button type="button" className="button" disabled={!isNamed(props.crease)} onClick={onStart}>
        Start scoring
      </button>
      <button type="button" className="button plain" onClick={onSkip}>
        Score without names
      </button>
      {children}
    </section>
  );
}

export const QUESTIONS: Record<Place, string> = {
  striker: 'Who is the next batter?',
  partner: 'Who is the next batter?',
  bowler: 'Who bowls this over?',
};

/** Who helped get the batter out. */
export const FIELDER_QUESTIONS: Partial<Record<Dismissal, string>> = {
  caught: 'Who took the catch?',
  stumped: 'Who made the stumping?',
  'run out': 'Who ran the batter out?',
};

/** One tap for the player who just came on, or who took a catch. */
export function NextPlayer({
  question,
  names,
  typing,
  onName,
  onSkip,
  children,
}: {
  question: string;
  names: string[];
  /** There is no squad, so the names are only the ones typed before. */
  typing: boolean;
  onName: (name: string) => void;
  onSkip: () => void;
  children?: ReactNode;
}) {
  const [typed, setTyped] = useState('');
  return (
    <section className="pad" aria-label={question}>
      <h2>{question}</h2>
      {names.length > 0 && (
        <div className="pad-how">
          {names.map((name) => (
            <button key={name} type="button" onClick={() => onName(name)}>
              {name}
            </button>
          ))}
        </div>
      )}
      {typing && (
        <Form submit="Save" onSubmit={async () => onName(typed.trim())}>
          <Field label={names.length > 0 ? 'Somebody else' : 'Name'}>
            {(id) => (
              <input
                id={id}
                required
                pattern=".*\S.*"
                maxLength={40}
                autoComplete="off"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            )}
          </Field>
        </Form>
      )}
      <button type="button" className="pad-cancel" onClick={onSkip}>
        Skip
      </button>
      {children}
    </section>
  );
}

/** Optional, and for putting a wrong name right. */
export function Players(props: Props) {
  const started = isNamed(props.crease);
  return (
    <details className="panel players" open={started || undefined}>
      <summary>
        <h2>Name the players</h2>
      </summary>
      <p className="quiet">
        Not needed for the score. With the names, the scorecard fills in too. The batters change
        ends by themselves.
      </p>
      <Names {...props} />
    </details>
  );
}

function Names({ crease, batting, bowling, onChange }: Props) {
  const started = isNamed(crease);
  return (
    <>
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
    </>
  );
}

export type Wicket = { howOut?: Dismissal; partner?: boolean; runs: number };

/** How the wicket fell. A run out also needs the runs, and who was out. */
export function WicketPad({
  crease,
  possible,
  onSave,
  onCancel,
}: {
  crease: Crease;
  possible: readonly Dismissal[];
  onSave: (wicket: Wicket) => void;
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
