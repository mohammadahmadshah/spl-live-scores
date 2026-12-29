import { useState } from 'react';
import type { TeamView } from '../../shared/updates';
import { ConfirmButton, Field, Form } from '../form';
import { TeamName } from '../HomePage';
import { request } from '../request';

type Props = { teams: TeamView[]; onChange: () => Promise<void> };

export function TeamsAdmin({ teams, onChange }: Props) {
  const [adding, setAdding] = useState(teams.length === 0);
  return (
    <>
      <div className="admin-heading">
        <h1>Teams</h1>
        {!adding && (
          <button type="button" className="button" onClick={() => setAdding(true)}>
            Add a team
          </button>
        )}
      </div>
      {adding && (
        <section className="panel">
          <h2>New team</h2>
          <TeamForm
            onChange={async () => {
              await onChange();
              setAdding(false);
            }}
          />
        </section>
      )}
      <ul className="admin-list">
        {teams.map((team) => (
          <li key={team.id}>
            <details>
              <summary>
                <TeamName team={team.name} />
                <span className="quiet">
                  Group {team.group}, {team.squad.length || 'no'} players
                </span>
              </summary>
              <TeamForm team={team} onChange={onChange} />
              <ConfirmButton
                label="Delete this team"
                question={`Delete ${team.name}? This cannot be undone.`}
                confirm="Delete"
                onConfirm={() => request('DELETE', `/api/admin/teams/${team.id}`).then(onChange)}
              />
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}

function TeamForm({ team, onChange }: { team?: TeamView; onChange: () => Promise<void> }) {
  const [name, setName] = useState(team?.name ?? '');
  const [group, setGroup] = useState(team?.group ?? '');
  const [squad, setSquad] = useState(team?.squad.join('\n') ?? '');
  const save = async () => {
    const players = squad.split('\n').filter((player) => player.trim());
    const body = { name, group, squad: players };
    if (team) await request('PUT', `/api/admin/teams/${team.id}`, body);
    else await request('POST', '/api/admin/teams', body);
    await onChange();
  };
  return (
    <Form submit={team ? 'Save team' : 'Add team'} onSubmit={save}>
      <div className="two">
        <Field label="Name">
          {(id) => (
            <input id={id} required value={name} onChange={(e) => setName(e.target.value)} />
          )}
        </Field>
        <Field label="Group">
          {(id) => (
            <input id={id} required value={group} onChange={(e) => setGroup(e.target.value)} />
          )}
        </Field>
      </div>
      <Field label="Players" hint="One full name on each line. Scorecards then show full names.">
        {(id) => (
          <textarea id={id} rows={11} value={squad} onChange={(e) => setSquad(e.target.value)} />
        )}
      </Field>
    </Form>
  );
}
