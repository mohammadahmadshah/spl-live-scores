import { useState } from 'react';
import type { MatchesResponse } from '../shared/api';
import { freshness, type MatchView } from '../shared/match';
import { formatOvers } from '../shared/scoring';
import { ageText, scoreText, situationText } from '../shared/text';
import { roundFilter, roundName } from '../shared/tournament';
import { type Filters, filterQuery, readFilters, sortMatches } from './matchList';
import { Footer, MessagePage, SampleNotice, SiteBar } from './Page';
import { teamStyle } from './teams';
import { ageOf, useApi, useSecondsSince } from './useApi';

const FIRST_FIXTURES = 6;

export function HomePage() {
  const { data, receivedAt, failed } = useApi<MatchesResponse>('/api/matches', 30, {
    merge: (old, match) => ({
      ...old,
      matches: old.matches.map((entry) => (entry.id === match.id ? match : entry)),
    }),
  });
  const [filters, setFilters] = useState(() => readFilters(window.location.search));
  const sinceReceived = useSecondsSince(receivedAt);
  const [showAll, setShowAll] = useState(false);

  if (!data) {
    return failed ? (
      <MessagePage title="The matches could not be loaded">
        <p>Check your connection. This page keeps trying.</p>
      </MessagePage>
    ) : (
      <MessagePage title="Loading matches" />
    );
  }

  const change = (next: Filters) => {
    setFilters(next);
    window.history.replaceState(null, '', window.location.pathname + filterQuery(next));
  };
  const { live, upcoming, finished } = sortMatches(data.matches, filters);
  const filtered = filters.group !== '' || filters.team !== '';
  const fixtures = showAll || filtered ? upcoming : upcoming.slice(0, FIRST_FIXTURES);

  return (
    <>
      {data.sample && <SampleNotice />}
      <header className="plain-header">
        <SiteBar />
      </header>
      {failed && (
        <p className="notice" role="status">
          No connection. These are the last scores we received.
        </p>
      )}
      <main className="home">
        <h1 className="visually-hidden">SPL T20 World Cup matches</h1>
        <FilterBar matches={data.matches} filters={filters} onChange={change} />

        <section className="live-matches" aria-labelledby="live">
          <h2 id="live">Live now</h2>
          {live.length > 0 ? (
            <ul>
              {live.map((match) => (
                <LiveMatch key={match.id} match={match} age={ageOf(match, sinceReceived)} />
              ))}
            </ul>
          ) : (
            <p className="panel">
              {filtered ? 'No live match for this selection.' : 'No match is live.'}
            </p>
          )}
        </section>

        <section aria-labelledby="fixtures">
          <h2 id="fixtures">Fixtures</h2>
          {upcoming.length > 0 ? (
            <ul className="match-list">
              {fixtures.map((match) => (
                <Fixture key={match.id} match={match} />
              ))}
            </ul>
          ) : (
            <p className="panel">No matches left to play.</p>
          )}
          {fixtures.length < upcoming.length && (
            <button type="button" className="more" onClick={() => setShowAll(true)}>
              Show all {upcoming.length} fixtures
            </button>
          )}
        </section>

        <section aria-labelledby="results">
          <h2 id="results">Results</h2>
          {finished.length > 0 ? (
            <ul className="match-list">
              {finished.map((match) => (
                <FinishedMatch key={match.id} match={match} />
              ))}
            </ul>
          ) : (
            <p className="panel">No results yet.</p>
          )}
        </section>
      </main>
      <p className="help">
        Watching a match? <a href="/score">Help with the scores</a>
      </p>
      <Footer />
    </>
  );
}

function FilterBar({
  matches,
  filters,
  onChange,
}: {
  matches: MatchView[];
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  // The groups by letter, then the later stages in the order they are played.
  const later = ['Super 8', 'Knockouts'];
  const groups = [...new Set(matches.map(roundFilter))].sort(
    (a, b) => later.indexOf(a) - later.indexOf(b) || a.localeCompare(b),
  );
  const inGroup = matches.filter((match) => !filters.group || roundFilter(match) === filters.group);
  const teams = [...new Set(inGroup.flatMap((match) => match.teams))].sort();
  return (
    <form className="filters" onSubmit={(event) => event.preventDefault()}>
      <label>
        Stage
        <select
          value={filters.group}
          // The team may not play in the new group, so changing the group clears it.
          onChange={(event) => onChange({ group: event.target.value, team: '' })}
        >
          <option value="">All</option>
          {groups.map((group) => (
            <option key={group} value={group}>
              {later.includes(group) ? group : `Group ${group}`}
            </option>
          ))}
        </select>
      </label>
      <label>
        Team
        <select
          value={filters.team}
          onChange={(event) => onChange({ ...filters, team: event.target.value })}
        >
          <option value="">All</option>
          {teams.map((team) => (
            <option key={team}>{team}</option>
          ))}
        </select>
      </label>
    </form>
  );
}

function LiveMatch({ match, age }: { match: MatchView; age: number | null }) {
  const current = match.innings.at(-1);
  if (!current) return null;
  const other = match.innings.length > 1 ? match.innings[0] : undefined;
  const trust = freshness(match, age);
  const waiting = match.teams.find((team) => team !== current.team);
  return (
    <li>
      <a className="live-match" href={`/match/${match.id}`} style={teamStyle(current.team)}>
        <span className="live-row">
          <span className="live-team">{current.team}</span>
          <span className="live-score">
            {scoreText(current)} <span>{formatOvers(current.balls)}</span>
          </span>
        </span>
        <span className="live-row live-other">
          <span>{other?.team ?? waiting}</span>
          <span>{other ? scoreText(other) : 'Yet to bat'}</span>
        </span>
        <span className="live-row">
          <span>
            {situationText(match) ??
              (current.runRate === null
                ? 'First innings'
                : `Run rate ${current.runRate.toFixed(2)}`)}
          </span>
        </span>
        {age !== null && trust === 'behind' && <span>Score from {ageText(age)}</span>}
        {age !== null && trust === 'lost' && (
          <span className="live-stale">Not updating. Last changed {ageText(age)}.</span>
        )}
      </a>
    </li>
  );
}

function Fixture({ match }: { match: MatchView }) {
  const [a, b] = match.teams;
  return (
    <li>
      <a href={`/match/${match.id}`}>
        <span className="fixture-teams">
          <TeamName team={a} />
          <TeamName team={b} />
        </span>
        <span className="quiet">
          {match.startsAt
            ? new Date(match.startsAt).toLocaleString(undefined, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                hour: 'numeric',
                minute: '2-digit',
              })
            : roundName(match)}
        </span>
      </a>
    </li>
  );
}

function FinishedMatch({ match }: { match: MatchView }) {
  const summary = situationText(match);
  return (
    <li>
      <a className="finished" href={`/match/${match.id}`}>
        {match.teams.map((team) => {
          const innings = match.innings.find((entry) => entry.team === team);
          return (
            <span key={team} className={match.result?.team === team ? 'side winner' : 'side'}>
              <TeamName team={team} />
              {innings && (
                <span>
                  {scoreText(innings)}{' '}
                  <span className="quiet side-overs">{formatOvers(innings.balls)}</span>
                </span>
              )}
            </span>
          );
        })}
        <span className="quiet">
          {summary}
          {!match.confirmed && '. Not confirmed yet.'}
        </span>
      </a>
    </li>
  );
}

export function TeamName({ team }: { team: string }) {
  return (
    <span className="team-name" style={teamStyle(team)}>
      {team}
    </span>
  );
}
