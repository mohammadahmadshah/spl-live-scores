import { useId, useState } from 'react';
import { type MatchView, tossFits } from '../../shared/match';
import type { AdminAction } from '../../shared/updates';
import { Field, Form } from '../form';

/** The toss as one choice: who won it and what they chose. */
const tossKey = (winner: string, chose: 'bat' | 'bowl') => `${chose} ${winner}`;

/** What the score does not say: the ground, the toss and the player of the match. */
export function DetailsForm({
  match,
  players,
  onSave,
}: {
  match: MatchView;
  players: string[];
  onSave: (action: AdminAction) => Promise<void>;
}) {
  const { ground: oldGround, toss: oldToss, playerOfMatch } = match.details ?? {};
  const [ground, setGround] = useState(oldGround ?? '');
  const [toss, setToss] = useState(oldToss ? tossKey(oldToss.winner, oldToss.chose) : '');
  const [player, setPlayer] = useState(playerOfMatch ?? '');
  const [saved, setSaved] = useState(false);
  // Only the first value counts, so it does not close when the toss is put right.
  const [open] = useState(!tossFits(match));
  const names = useId();
  const [first] = match.innings;
  // Who batted first rules out half of the choices.
  const tosses = match.teams.flatMap((winner) =>
    (['bat', 'bowl'] as const)
      .filter((chose) => !first || (winner === first.team) === (chose === 'bat'))
      .map((chose) => ({ winner, chose, key: tossKey(winner, chose) })),
  );

  const save = async () => {
    const chosen = tosses.find(({ key }) => key === toss);
    await onSave({
      type: 'details',
      ground: ground.trim() || null,
      toss: chosen ? { winner: chosen.winner, chose: chosen.chose } : null,
      playerOfMatch: player.trim() || null,
    });
    setSaved(true);
  };

  return (
    <details open={open}>
      <summary>
        <h2>Match details</h2>
      </summary>
      <Form
        submit="Save details"
        onSubmit={save}
        onChange={() => setSaved(false)}
        done={saved ? 'Saved.' : undefined}
      >
        <p className="quiet">Leave empty what you do not know. The page then leaves it out.</p>
        <Field label="Ground">
          {(id) => (
            <input
              id={id}
              maxLength={60}
              autoComplete="off"
              value={ground}
              onChange={(event) => setGround(event.target.value)}
            />
          )}
        </Field>
        <Field label="Toss">
          {(id) => (
            <select id={id} value={toss} onChange={(event) => setToss(event.target.value)}>
              <option value="">Not known</option>
              {tosses.map(({ winner, chose, key }) => (
                <option key={key} value={key}>
                  {winner}, chose to {chose} first
                </option>
              ))}
            </select>
          )}
        </Field>
        {!tossFits(match) && (
          <p className="problem">
            The saved toss says that {oldToss?.winner} chose to {oldToss?.chose} first, but{' '}
            {first?.team} batted first. The match page leaves it out. Choose the toss again and
            save.
          </p>
        )}
        <Field label="Player of the match">
          {(id) => (
            <input
              id={id}
              list={names}
              maxLength={40}
              autoComplete="off"
              value={player}
              onChange={(event) => setPlayer(event.target.value)}
            />
          )}
        </Field>
        <datalist id={names}>
          {[...new Set(players)].map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </Form>
    </details>
  );
}
