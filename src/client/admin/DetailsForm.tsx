import { useId, useState } from 'react';
import type { MatchView } from '../../shared/match';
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
  const names = useId();
  const [first] = match.innings;
  // Who batted first rules out half of the choices.
  const tosses = match.teams.flatMap((winner) =>
    (['bat', 'bowl'] as const)
      .filter((chose) => !first || (winner === first.team) === (chose === 'bat'))
      .map((chose) => ({ winner, chose, key: tossKey(winner, chose) })),
  );

  const save = () => {
    const chosen = tosses.find(({ key }) => key === toss);
    return onSave({
      type: 'details',
      ground: ground.trim() || null,
      toss: chosen ? { winner: chosen.winner, chose: chosen.chose } : null,
      playerOfMatch: player.trim() || null,
    });
  };

  return (
    <Form submit="Save details" onSubmit={save}>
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
                {winner} won it and chose to {chose} first
              </option>
            ))}
          </select>
        )}
      </Field>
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
  );
}
