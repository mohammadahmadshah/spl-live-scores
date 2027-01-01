import { useState } from 'react';
import type { MatchesResponse } from '../../shared/api';
import type { MatchView } from '../../shared/match';
import { scoreText, situationText } from '../../shared/text';
import { roundName } from '../../shared/tournament';
import type { LeftOutResponse, TeamView } from '../../shared/updates';
import { request } from '../request';
import { useApi } from '../useApi';
import { FixtureForm } from './FixtureForm';

/** What the admin has to do comes first. */
const SECTIONS: [string, (match: MatchView) => boolean][] = [
  ['To confirm', (match) => match.status === 'finished' && !match.confirmed],
  ['Being played', ({ status }) => status !== 'finished' && status !== 'upcoming'],
  ['Not started', ({ status }) => status === 'upcoming'],
  ['Confirmed', (match) => match.confirmed],
];

function stateOf(match: MatchView) {
  const scores = match.innings.map((innings) => `${innings.team} ${scoreText(innings)}`).join(', ');
  return [roundName(match), scores, situationText(match)].filter(Boolean).join('. ');
}

export function MatchesAdmin({ teams }: { teams: TeamView[] }) {
  const { data, failed } = useApi<MatchesResponse>('/api/matches', 30, {
    merge: (old, match) => ({
      ...old,
      matches: old.matches.map((entry) => (entry.id === match.id ? match : entry)),
    }),
  });
  const [adding, setAdding] = useState(false);
  // The server decides, because the teams on this page can be older than the matches.
  const left = useApi<LeftOutResponse>('/api/admin/left-out', 30);
  const isLeftOut = (match: MatchView) => left.data?.matches.includes(match.id) ?? false;
  return (
    <>
      <div className="admin-heading">
        <h1>Matches</h1>
        {!adding && teams.length > 1 && (
          <button type="button" className="button" onClick={() => setAdding(true)}>
            Add a match
          </button>
        )}
      </div>
      {teams.length < 2 && (
        <p>
          Add the <a href="/admin/teams">teams</a> first.
        </p>
      )}
      {adding && (
        <section className="panel">
          <h2>New match</h2>
          <FixtureForm
            teams={teams}
            submit="Add match"
            onSave={async (fixture) => {
              const { id } = await request<{ id: string }>('POST', '/api/admin/matches', fixture);
              window.location.assign(`/admin/match/${id}`);
            }}
          />
        </section>
      )}
      {!data && <p>{failed ? 'The matches could not be loaded.' : 'Loading'}</p>}
      {data && (
        <>
          {left.failed && (
            <p>Could not check whether the table leaves any of these matches out. Trying again.</p>
          )}
          <MatchLinks title="Left out of the table" matches={data.matches.filter(isLeftOut)}>
            These are group matches, but their teams are not both in that group. Put the teams in
            the right group, or delete the match.
          </MatchLinks>
          {SECTIONS.map(([title, belongs]) => (
            <MatchLinks
              key={title}
              title={title}
              matches={data.matches.filter((match) => !isLeftOut(match) && belongs(match))}
            />
          ))}
        </>
      )}
    </>
  );
}

function MatchLinks({
  title,
  matches,
  children,
}: {
  title: string;
  matches: MatchView[];
  children?: string;
}) {
  if (matches.length === 0) return null;
  return (
    <section>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      <ul className="admin-list">
        {matches.map((match) => (
          <li key={match.id}>
            <a href={`/admin/match/${match.id}`}>
              <strong>{match.teams.join(' v ')}</strong>
              <span className="quiet">{stateOf(match)}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
