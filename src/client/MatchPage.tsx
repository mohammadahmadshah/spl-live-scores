import { useEffect, useState } from 'react';
import type { MatchResponse } from '../shared/api';
import {
  ballsLeftInOver,
  type Freshness,
  freshness,
  type InningsView,
  type MatchView,
  overNumber,
} from '../shared/match';
import { BALLS_PER_OVER, formatOvers, isFreeHit } from '../shared/scoring';
import { parseStream } from '../shared/streams';
import {
  ageText,
  ballText,
  opponentOf,
  overText,
  scoreText,
  shareText,
  situationText,
} from '../shared/text';
import { roundName } from '../shared/tournament';
import { OverChart } from './OverChart';
import { Footer, MessagePage, SampleNotice, SiteBar } from './Page';
import { ScorecardPanel } from './ScorecardPanel';
import { teamStyle } from './teams';
import { ageOf, useApi, useSecondsSince } from './useApi';

export function MatchPage({ id }: { id: string }) {
  const { data, receivedAt, failed, notFound } = useApi<MatchResponse>(`/api/matches/${id}`, 15, {
    match: id,
    merge: (old, match) => ({ ...old, match }),
  });
  const sinceReceived = useSecondsSince(receivedAt);
  const match = data?.match;

  useEffect(() => {
    if (match) document.title = shareText(match).title;
  }, [match]);

  if (notFound) {
    return (
      <MessagePage title="This match does not exist">
        <a href="/">See all matches</a>
      </MessagePage>
    );
  }
  if (!match) {
    return failed ? (
      <MessagePage title="The score could not be loaded">
        <p>Check your connection. This page keeps trying.</p>
      </MessagePage>
    ) : (
      <MessagePage title="Loading the score" />
    );
  }

  const age = ageOf(match, sinceReceived);
  return (
    <>
      {data.sample && <SampleNotice />}
      <MatchHeader match={match} age={age} />
      {failed && (
        <p className="notice" role="status">
          No connection. This is the last score we received.
        </p>
      )}
      <MatchBody match={match} age={age} />
      <Footer />
    </>
  );
}

function MatchHeader({ match, age }: { match: MatchView; age: number | null }) {
  const [first, second] = match.innings;
  const current = second ?? first;
  const trust = freshness(match, age);
  const stale = trust === 'lost';
  const situation = situationText(match);

  if (!current) {
    return (
      <header className="plain-header">
        <SiteBar />
        <h1 className="versus">
          {match.teams.map((team, i) => (
            <span key={team} style={teamStyle(team)}>
              {i === 1 && <span className="visually-hidden"> v </span>}
              {team}
            </span>
          ))}
        </h1>
        <p className="round">{roundName(match)}</p>
      </header>
    );
  }

  // A finished match takes the winner's colour.
  const lead = match.result?.team ?? current.team;
  const main = match.innings.find((innings) => innings.team === lead) ?? current;
  const other = match.innings.find((innings) => innings !== main);
  return (
    <header className="score-header" style={teamStyle(main.team)}>
      <div className="score-top">
        <SiteBar />
        {other && (
          <p className="other-innings" style={teamStyle(other.team)}>
            <span>{other.team}</span>
            <span>
              <strong>{scoreText(other)}</strong> in {formatOvers(other.balls).replace('.0', '')}{' '}
              overs
            </span>
          </p>
        )}
      </div>
      <div className="score-main">
        <div className="score-team">
          <h1>
            {main.team}
            <span className="visually-hidden"> v {opponentOf(match, main.team)}</span>
          </h1>
          <StatusLabel match={match} trust={trust} />
        </div>
        <p className={stale ? 'score stale' : 'score'}>
          <span className={main.wickets === 10 ? 'runs long' : 'runs'}>{scoreText(main)}</span>
          <span className="score-overs">
            <strong>{formatOvers(main.balls)}</strong> of {match.overs} overs
          </span>
        </p>
        {situation && <p className="situation">{situation}</p>}
        <p className="score-age">{roundName(match)}</p>
        {trust === 'behind' && age !== null && (
          <p className="score-age">Score from {ageText(age)}</p>
        )}
      </div>
      {stale && age !== null && (
        <p className="notice" role="status">
          Last updated {ageText(age)}. The match may have moved on.
        </p>
      )}
    </header>
  );
}

function StatusLabel({ match, trust }: { match: MatchView; trust: Freshness }) {
  if (trust === 'lost') return <span className="label outline">Not updating</span>;
  if (match.status === 'live') return <span className="label live">Live</span>;
  const text = {
    'innings-break': 'Innings break',
    'super-over': 'Super over',
    finished: match.confirmed ? 'Result' : 'Result not confirmed yet',
    upcoming: 'Not started',
  }[match.status];
  return <span className="label">{text}</span>;
}

function MatchBody({ match, age }: { match: MatchView; age: number | null }) {
  const current = match.innings.at(-1);
  const playing = match.status === 'live';
  // At the break, the next side to bat is the one to watch.
  const watching =
    current && (match.status === 'innings-break' ? opponentOf(match, current.team) : current.team);

  return (
    <main className="match-body" style={current && teamStyle(current.team)}>
      <div className="match-main">
        {match.status === 'upcoming' && (
          <section className="panel">
            <h2>Not started</h2>
            <p>
              {match.startsAt
                ? `Starts ${new Date(match.startsAt).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}.`
                : 'No time has been set.'}{' '}
              The score appears here once the match is being scored.
            </p>
          </section>
        )}
        {match.enteredAfter && (
          <p className="panel">Added after the match, so there is no ball by ball.</p>
        )}
        {match.noResult && !current && (
          <p className="panel">This match had no result. Both teams share the points.</p>
        )}
        {watching && match.status !== 'finished' && <StreamPlayer match={match} team={watching} />}
        <OverChart match={match} />
        {match.innings.toReversed().map((innings) => (
          <ScorecardPanel
            key={innings.team}
            innings={innings}
            bowlers={opponentOf(match, innings.team)}
          />
        ))}
        {match.innings.toReversed().map((innings) => (
          <EarlierOvers key={innings.team} innings={innings} open={innings === current} />
        ))}
      </div>
      <div className="match-side">
        {playing && current && <ThisOver innings={current} match={match} age={age} />}
        {match.status !== 'finished' && <StreamLinks match={match} team={watching} />}
      </div>
    </main>
  );
}

function ThisOver({
  innings,
  match,
  age,
}: {
  innings: InningsView;
  match: MatchView;
  age: number | null;
}) {
  const { thisOver, runRate } = innings;
  const left = ballsLeftInOver(innings);
  // The score was set directly part way through the over.
  const unknown = thisOver.length === 0 && left < BALLS_PER_OVER;
  return (
    <section className="panel this-over">
      <div className="panel-heading">
        <h2>Over {overNumber(innings)}</h2>
        {thisOver.length > 0 && <span className="quiet">{overText(thisOver)}</span>}
      </div>
      {isFreeHit(innings) && <p className="free-hit">Free hit next</p>}
      {unknown ? (
        <p className="quiet">The balls so far in this over were not recorded.</p>
      ) : (
        <ol className="balls">
          {thisOver.map((ball, i) => {
            const boundary = !ball.extra && (ball.runs === 4 || ball.runs === 6);
            const text = ballText(ball);
            const kind = ball.wicket ? 'ball wicket' : boundary ? 'ball boundary' : 'ball';
            return (
              <li key={i} className={text.length > 2 ? `${kind} small` : kind}>
                {text}
              </li>
            );
          })}
          {Array.from({ length: left }, (_, i) => (
            <li key={`left-${i}`} className="ball left" aria-hidden="true" />
          ))}
        </ol>
      )}
      <p className="rates">
        {runRate !== null && (
          <span>
            Run rate <strong>{runRate.toFixed(2)}</strong>
          </span>
        )}
        {match.chase && (
          <span>
            Needed <strong>{match.chase.requiredRate.toFixed(2)}</strong>
          </span>
        )}
        {age !== null && <span>Updated {ageText(age)}</span>}
      </p>
    </section>
  );
}

/** Plays the stream on wide screens. Phones get the link instead, which opens the app. */
function StreamPlayer({ match, team }: { match: MatchView; team: string }) {
  const [wide] = useState(() => window.matchMedia('(min-width: 900px)').matches);
  const stream = parseStream(match.streams[team]);
  if (!wide || !stream?.embedUrl) return null;
  return (
    <iframe
      className="player"
      src={stream.embedUrl}
      title={`${team}'s stream`}
      allow="fullscreen; encrypted-media; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

function StreamLinks({ match, team }: { match: MatchView; team: string | undefined }) {
  const links = (team ? [team] : match.teams).flatMap((name) => {
    const stream = parseStream(match.streams[name]);
    return stream ? [{ name, ...stream }] : [];
  });
  if (links.length === 0) {
    return team ? <p className="panel quiet">No stream link for {team} yet.</p> : null;
  }
  return links.map(({ name, url, site }) => (
    <a
      key={name}
      className="stream-link"
      style={teamStyle(name)}
      href={url}
      target="_blank"
      rel="noreferrer"
    >
      <span>Watch {name} bat</span>
      <span>{site}</span>
    </a>
  ));
}

function EarlierOvers({ innings, open }: { innings: InningsView; open: boolean }) {
  if (innings.overs.length === 0) return null;
  return (
    <details className="panel earlier" open={open}>
      <summary>
        <h2>{innings.team}, over by over</h2>
      </summary>
      <ol>
        {innings.overs.toReversed().map(({ number, runs, balls, total }) => (
          <li key={number}>
            <span className="quiet">{number}</span>
            <span className="earlier-balls">{balls?.map(ballText).join(' ')}</span>
            <span>
              {runs} {runs === 1 ? 'run' : 'runs'}{' '}
              <span className="quiet">
                {total.runs}/{total.wickets}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}
