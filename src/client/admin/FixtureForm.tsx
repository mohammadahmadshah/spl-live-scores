import { useState } from 'react';
import type { Stage } from '../../shared/tournament';
import type { FixtureInput, TeamView } from '../../shared/updates';
import { Field, Form } from '../form';

/** `datetime-local` works in the admin's own time zone, without saying so. */
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function FixtureForm({
  fixture,
  teams,
  fixedTeams = false,
  submit,
  onSave,
}: {
  fixture?: FixtureInput;
  teams: TeamView[];
  fixedTeams?: boolean;
  submit: string;
  onSave: (fixture: FixtureInput) => Promise<unknown>;
}) {
  const [stage, setStage] = useState<Stage>(fixture?.stage ?? 'group');
  const [number, setNumber] = useState(fixture?.group === '2' ? '2' : '1');
  const [teamA, setTeamA] = useState(fixture?.teamA ?? 0);
  const [teamB, setTeamB] = useState(fixture?.teamB ?? 0);
  const [startsAt, setStartsAt] = useState(toLocal(fixture?.startsAt ?? null));
  const [streamA, setStreamA] = useState(fixture?.streamA ?? '');
  const [streamB, setStreamB] = useState(fixture?.streamB ?? '');
  const [overs, setOvers] = useState(String(fixture?.overs ?? 20));
  const find = (id: number) => teams.find((team) => team.id === id);
  const inGroups = stage === 'group';
  const opponents = teams.filter(
    (team) =>
      team.id !== teamA &&
      // Teams that cannot change stay visible, and the server says what is wrong with them.
      (fixedTeams || !inGroups || team.group === find(teamA)?.group),
  );

  const save = () =>
    onSave({
      stage,
      group: inGroups ? (find(teamA)?.group ?? '') : stage === 'final' ? '' : number,
      teamA,
      teamB,
      overs: Number(overs),
      startsAt: startsAt ? new Date(startsAt).toISOString() : null,
      streamA: streamA.trim() || null,
      streamB: streamB.trim() || null,
    });
  return (
    <Form submit={submit} onSubmit={save}>
      <div className="two">
        <Field label="Stage">
          {(id) => (
            <select
              id={id}
              value={stage}
              onChange={(event) => {
                const next = event.target.value as Stage;
                setStage(next);
                const apart = next === 'group' && find(teamA)?.group !== find(teamB)?.group;
                if (apart && !fixedTeams) setTeamB(0);
              }}
            >
              <option value="group">Group stage</option>
              <option value="super-8">Super 8</option>
              <option value="semi-final">Semi-final</option>
              <option value="final">Final</option>
            </select>
          )}
        </Field>
        {(stage === 'super-8' || stage === 'semi-final') && (
          <Field label={stage === 'super-8' ? 'Super 8 group' : 'Which semi-final'}>
            {(id) => (
              <select id={id} value={number} onChange={(event) => setNumber(event.target.value)}>
                <option>1</option>
                <option>2</option>
              </select>
            )}
          </Field>
        )}
      </div>
      <div className="two">
        <Field label="Team">
          {(id) => (
            <select
              id={id}
              required
              disabled={fixedTeams}
              value={teamA || ''}
              onChange={(event) => {
                const next = Number(event.target.value);
                setTeamA(next);
                const apart = inGroups && find(next)?.group !== find(teamB)?.group;
                if (apart || next === teamB) setTeamB(0);
              }}
            >
              <option value="">Choose</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Plays against">
          {(id) => (
            <select
              id={id}
              required
              disabled={fixedTeams || !teamA}
              value={teamB || ''}
              onChange={(event) => setTeamB(Number(event.target.value))}
            >
              <option value="">Choose</option>
              {opponents.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <div className="two">
        <Field label="Start time" hint="Your own time zone. Leave it empty if it is not known.">
          {(id) => (
            <input
              id={id}
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
            />
          )}
        </Field>
        <Field label="Overs">
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              required
              value={overs}
              onChange={(event) => setOvers(event.target.value)}
            />
          )}
        </Field>
      </div>
      {(
        [
          [teamA, streamA, setStreamA],
          [teamB, streamB, setStreamB],
        ] as const
      ).map(([team, value, set], i) => (
        <Field
          key={i === 0 ? 'a' : 'b'}
          label={`Stream while ${find(team)?.name ?? (i === 0 ? 'the first team' : 'the second team')} bat`}
        >
          {(id) => (
            <input
              id={id}
              type="url"
              placeholder="https://"
              value={value}
              onChange={(event) => set(event.target.value)}
            />
          )}
        </Field>
      ))}
    </Form>
  );
}
