import { useCallback, useEffect, useState } from 'react';
import type { Change } from '../../shared/history';
import { type MatchView, tossFits } from '../../shared/match';
import { formatOvers, parseOvers } from '../../shared/scoring';
import { ballText, scoreText, situationText } from '../../shared/text';
import type { AdminAction, AdminMatch, ScoreUpdate, TeamView } from '../../shared/updates';
import { ConfirmButton, Field, Form, Problem, useAction } from '../form';
import { RequestError, request } from '../request';
import { CardForm } from './CardForm';
import { DetailsForm } from './DetailsForm';
import { FixtureForm } from './FixtureForm';

export function MatchAdmin({ id, teams }: { id: string; teams: TeamView[] }) {
  const path = `/api/admin/matches/${id}`;
  const [data, setData] = useState<AdminMatch | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  const reload = useCallback(async () => {
    try {
      setData(await request<AdminMatch>('GET', path));
      setProblem(null);
    } catch (caught) {
      setProblem(caught instanceof RequestError ? caught.message : 'Something went wrong.');
    }
  }, [path]);
  useEffect(() => void reload(), [reload]);

  if (!data) return <p>{problem ?? 'Loading'}</p>;
  const { match, fixture, scoredBy, history } = data;
  const act = (action: AdminAction) =>
    run(async () => {
      await request('POST', `${path}/actions`, action);
      await reload();
    });

  return (
    <>
      <div>
        <h1>{match.teams.join(' v ')}</h1>
        <p className="links">
          <a href={`/match/${id}`}>Open the match page</a>
          {!match.confirmed && <a href={`/score/${id}`}>Score or correct it</a>}
        </p>
      </div>
      {problem && <Problem error={problem} />}

      <section className="panel">
        <h2>Score</h2>
        {match.innings.length === 0 && !match.noResult && <p>Nothing has been scored yet.</p>}
        {match.innings.map((innings) => (
          <p key={innings.team}>
            {innings.team} <strong>{scoreText(innings)}</strong> in {formatOvers(innings.balls)}{' '}
            overs
          </p>
        ))}
        {situationText(match) && <p>{situationText(match)}</p>}
        {scoredBy && !match.confirmed && (
          <div className="buttons">
            <p>{scoredBy.name} took over this match, so automatic readings are off.</p>
            <button
              type="button"
              className="button plain"
              disabled={busy}
              onClick={() => act({ type: 'release' })}
            >
              Let automatic readings in
            </button>
          </div>
        )}
        {match.status === 'super-over' && (
          <div className="buttons">
            <p>Who won the super over?</p>
            {match.teams.map((team) => (
              <button
                key={team}
                type="button"
                className="button"
                disabled={busy}
                onClick={() => act({ type: 'super-over', winner: team })}
              >
                {team}
              </button>
            ))}
          </div>
        )}
        <div className="buttons">
          {match.result && 'bySuperOver' in match.result && !match.confirmed && (
            <button
              type="button"
              className="button plain"
              disabled={busy}
              onClick={() => act({ type: 'super-over', winner: null })}
            >
              Change the super over winner
            </button>
          )}
          {(match.result || match.noResult) && (
            <button
              type="button"
              className={match.confirmed ? 'button plain' : 'button'}
              disabled={busy}
              onClick={() => act({ type: 'confirm', value: !match.confirmed })}
            >
              {match.confirmed ? 'Open the result again' : 'Confirm the result'}
            </button>
          )}
          {!match.confirmed && (match.noResult || !match.result) && (
            <button
              type="button"
              className="button plain"
              disabled={busy}
              onClick={() => act({ type: 'no-result', value: !match.noResult })}
            >
              {match.noResult ? 'It was not a no result' : 'Mark as no result'}
            </button>
          )}
        </div>
        <Problem error={error} />
      </section>

      {!match.confirmed && !match.noResult && (
        <section className="panel">
          <details open={match.innings.length === 0}>
            <summary>
              <h2>Enter the final scores</h2>
            </summary>
            <ResultForm
              match={match}
              onSave={async (action) => {
                await request('POST', `${path}/actions`, action);
                await reload();
              }}
            />
          </details>
        </section>
      )}

      {!match.confirmed &&
        match.innings.map((innings, i) => {
          const own = innings.team === match.teams[0] ? 0 : 1;
          return (
            // A new form whenever the saved card changes, so it never shows old numbers.
            <section key={`${innings.team}-${JSON.stringify(innings.card)}`} className="panel">
              <details>
                <summary>
                  <h2>{innings.team} scorecard</h2>
                </summary>
                <CardForm
                  innings={innings}
                  batting={data.squads[own]}
                  bowling={data.squads[own === 0 ? 1 : 0]}
                  onSave={async (event) => {
                    await request('POST', `/api/matches/${id}/scores`, {
                      requestId: crypto.randomUUID(),
                      innings: i === 0 ? 1 : 2,
                      event,
                      takeOver: true,
                    } satisfies ScoreUpdate);
                    await reload();
                  }}
                />
              </details>
            </section>
          );
        })}

      <section className="panel">
        <details open={!tossFits(match) || undefined}>
          <summary>
            <h2>Match details</h2>
          </summary>
          <DetailsForm
            match={match}
            players={data.squads.flat()}
            onSave={async (action) => {
              await request('POST', `${path}/actions`, action);
              await reload();
            }}
          />
        </details>
      </section>

      <section className="panel">
        <details>
          <summary>
            <h2>Fixture and streams</h2>
          </summary>
          <FixtureForm
            fixture={fixture}
            teams={teams}
            fixedTeams={match.innings.length > 0}
            submit="Save fixture"
            onSave={async (next) => {
              await request('PUT', path, next);
              await reload();
            }}
          />
          <ConfirmButton
            label="Delete this match"
            question="Delete the match and everything scored in it? This cannot be undone."
            confirm="Delete"
            onConfirm={async () => {
              await request('DELETE', path);
              window.location.assign('/admin');
            }}
          />
        </details>
      </section>

      {history.length > 0 && (
        <section className="panel">
          <details>
            <summary>
              <h2>History</h2>
            </summary>
            <ol className="history">
              {history.map(({ number, change, madeBy, madeAt }) => (
                <li key={number}>
                  <span>{changeText(change)}</span>
                  <span className="quiet">
                    {madeBy}, {new Date(madeAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ol>
          </details>
        </section>
      )}
    </>
  );
}

function changeText(change: Change): string {
  if (change.type === 'undo') return 'Undo';
  if (change.type === 'result') return 'Final scores entered';
  if (change.type === 'super-over') {
    return change.winner ? 'Super over winner set' : 'Super over winner removed';
  }
  if (change.type === 'no-result') return change.value ? 'No result' : 'No result removed';
  if (change.type === 'confirm') return change.value ? 'Result confirmed' : 'Result opened again';
  if (change.type === 'details') return 'Match details saved';
  const { event, innings } = change;
  const what = {
    ball: () => (event.type === 'ball' ? `Ball: ${ballText(event)}` : ''),
    set: () =>
      event.type === 'set' ? `Score ${scoreText(event)} after ${formatOvers(event.balls)}` : '',
    end: () => 'Innings ended',
    card: () => 'Scorecard entered',
  }[event.type]();
  return `${what}, innings ${innings}`;
}

type Total = { runs: string; wickets: string; overs: string };

function ResultForm({
  match,
  onSave,
}: {
  match: MatchView;
  onSave: (action: AdminAction) => Promise<void>;
}) {
  const [first, setFirst] = useState(match.innings[0]?.team ?? match.teams[0]);
  const [totals, setTotals] = useState<Record<string, Total>>(() =>
    Object.fromEntries(
      match.teams.map((team) => {
        const innings = match.innings.find((entry) => entry.team === team);
        return [
          team,
          {
            runs: innings ? String(innings.runs) : '',
            wickets: innings ? String(innings.wickets) : '',
            overs: innings ? formatOvers(innings.balls) : '',
          },
        ];
      }),
    ),
  );
  const [one, two] = match.teams;
  const order = first === one ? [one, two] : [two, one];
  const change = (team: string, key: keyof Total, value: string) =>
    setTotals((old) => ({ ...old, [team]: { ...(old[team] as Total), [key]: value } }));
  const read = (team: string) => {
    const { runs, wickets, overs } = totals[team] as Total;
    return { team, runs: Number(runs), wickets: Number(wickets), balls: parseOvers(overs) };
  };

  return (
    <Form
      submit="Save final scores"
      onSubmit={() =>
        onSave({ type: 'result', innings: [read(order[0] ?? one), read(order[1] ?? two)] })
      }
    >
      {match.innings.length > 0 && (
        <p className="quiet">This replaces everything scored so far in this match.</p>
      )}
      <Field label="Batted first">
        {(id) => (
          <select id={id} value={first} onChange={(event) => setFirst(event.target.value)}>
            {match.teams.map((team) => (
              <option key={team}>{team}</option>
            ))}
          </select>
        )}
      </Field>
      {order.map((team) => (
        <fieldset key={team}>
          <legend>{team}</legend>
          <div className="three">
            {(
              [
                ['runs', 'Runs'],
                ['wickets', 'Wickets'],
                ['overs', 'Overs'],
              ] as const
            ).map(([key, label]) => (
              <Field key={key} label={label}>
                {(id) => (
                  <input
                    id={id}
                    required
                    autoComplete="off"
                    inputMode={key === 'overs' ? 'decimal' : 'numeric'}
                    pattern={key === 'overs' ? '\\d+(\\.[0-5])?' : '\\d+'}
                    title={key === 'overs' ? 'For example 17.2' : 'A whole number'}
                    value={totals[team]?.[key] ?? ''}
                    onChange={(event) => change(team, key, event.target.value)}
                  />
                )}
              </Field>
            ))}
          </div>
        </fieldset>
      ))}
    </Form>
  );
}
