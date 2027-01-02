import { useEffect, useState } from 'react';
import type { MatchResponse } from '../shared/api';
import {
  ballsLeftInOver,
  type Freshness,
  freshness,
  type InningsView,
  type MatchView,
  overNumber,
  topPlayers,
} from '../shared/match';
import { shortNames } from '../shared/players';
import { BALLS_PER_OVER, type BallEvent, formatOvers } from '../shared/scoring';
import { parseStream } from '../shared/streams';
import {
  ageText,
  ballText,
  detailRows,
  opponentOf,
  overText,
  scoreText,
  shareText,
  situationText,
} from '../shared/text';
import { roundName } from '../shared/tournament';
import { ballColour } from './ball';
import { OverChart } from './OverChart';
import { Footer, MessagePage, SampleNotice, SiteBar } from './Page';
import { PlayerLink } from './PlayerLink';
import { Scorecard } from './Scorecard';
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
      <MatchBody match={match} squads={data.squads} age={age} />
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
  const otherInnings = other && (
    <p className="other-innings" style={teamStyle(other.team)}>
      <span>{other.team}</span>
      <span>
        <strong>{scoreText(other)}</strong> in {formatOvers(other.balls).replace('.0', '')} overs
      </span>
    </p>
  );
  return (
    <header className="score-header" style={teamStyle(main.team)}>
      <div className="score-top">
        <SiteBar />
        {other === first && otherInnings}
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
      {other === second && otherInnings}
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

/** Shortens the names of one side. A name that was typed in may not be in the squad. */
function shortNamesOf(match: MatchView, squads: MatchResponse['squads'], team: string) {
  const seen = match.innings.flatMap(({ team: batting, card }) =>
    (batting === team ? (card?.batting ?? []) : (card?.bowling ?? [])).map(({ name }) => name),
  );
  const squad = squads[team === match.teams[0] ? 0 : 1];
  return shortNames([...squad, ...seen]);
}

function MatchBody({
  match,
  squads,
  age,
}: {
  match: MatchView;
  squads: MatchResponse['squads'];
  age: number | null;
}) {
  const shorten = (team: string) => shortNamesOf(match, squads, team);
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
        {match.noResult && (
          <p className="panel">
            This match had no result.
            {(match.stage === 'group' || match.stage === 'super-8') &&
              ' Both teams share the points.'}
          </p>
        )}
        {watching && match.status !== 'finished' && <StreamPlayer match={match} team={watching} />}
        <OverChart match={match} />
        {match.innings.map((innings) => (
          <InningsPanel
            key={innings.team}
            innings={innings}
            bowlers={opponentOf(match, innings.team)}
            short={shorten(opponentOf(match, innings.team))}
            playing={match.status !== 'finished' && innings === current}
          />
        ))}
        {(playing || match.status === 'innings-break') && !match.innings.some(isNamed) && (
          <p className="panel quiet">
            The scorer has not named any players yet. The scorecard appears here once they do.
          </p>
        )}
        {(match.status !== 'upcoming' || match.details) && <Details match={match} />}
      </div>
      <div className="match-side">
        {(match.status === 'finished' || match.status === 'super-over') && (
          <Summary match={match} shorten={shorten} />
        )}
        {playing && current && <ThisOver innings={current} match={match} age={age} />}
        {match.status !== 'finished' && <StreamLinks match={match} team={watching} />}
      </div>
    </main>
  );
}

function Details({ match }: { match: MatchView }) {
  return (
    <section className="panel details">
      <h2>Match details</h2>
      <dl>
        {match.startsAt && (
          <div>
            <dt>Date</dt>
            <dd>
              {new Date(match.startsAt).toLocaleString(undefined, {
                dateStyle: 'long',
                timeStyle: 'short',
              })}
            </dd>
          </div>
        )}
        {detailRows(match).map(([label, text]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const isNamed = ({ card }: InningsView) =>
  card !== null && card.batting.length + card.bowling.length > 0;

/** Says why something a reader looks for is not there. */
function missingText({ enteredAfter, innings }: MatchView): string | null {
  const names = innings.some(isNamed);
  const overs = innings.some((entry) => entry.overs.length > 0);
  if (enteredAfter && !names && !overs) {
    return 'Added after the match from the final score. The overs and the players were not recorded.';
  }
  if (!names) return 'No players were named while scoring, so there is no scorecard.';
  if (!overs) return 'The overs were not recorded.';
  return null;
}

/** Both sides at a glance: the total and who did best. */
function Summary({
  match,
  shorten,
}: {
  match: MatchView;
  shorten: (team: string) => (name: string) => string;
}) {
  if (match.innings.length === 0) return null;
  const missing = missingText(match);
  return (
    <section className="panel summary">
      <h2>Summary</h2>
      {match.innings.map((innings) => {
        const { batters, bowlers } = topPlayers(innings);
        const opponent = opponentOf(match, innings.team);
        const [short, shortBowler] = [shorten(innings.team), shorten(opponent)];
        return (
          <div key={innings.team} className="summary-side" style={teamStyle(innings.team)}>
            <h3>
              <span>{innings.team}</span>
              <span>
                {scoreText(innings)}{' '}
                <span className="quiet">{formatOvers(innings.balls)} overs</span>
              </span>
            </h3>
            {batters.length + bowlers.length > 0 && (
              <div className="summary-best">
                <ul aria-label={`${innings.team}, most runs`}>
                  {batters.map(({ name, runs, balls, out }) => (
                    <li key={name}>
                      <PlayerLink team={innings.team} name={name}>
                        {short(name)}
                      </PlayerLink>
                      <span>
                        <strong>
                          {runs}
                          {!out && innings.card?.complete && '*'}
                        </strong>{' '}
                        ({balls ?? '-'})
                      </span>
                    </li>
                  ))}
                </ul>
                <ul aria-label={`${opponent}, most wickets`}>
                  {bowlers.map(({ name, wickets, runs }) => (
                    <li key={name}>
                      <PlayerLink team={opponent} name={name}>
                        {shortBowler(name)}
                      </PlayerLink>
                      <strong>
                        {wickets}/{runs ?? '-'}
                      </strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );
      })}
      {missing && <p className="quiet">{missing}</p>}
    </section>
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
      {innings.freeHit && <p className="free-hit">Free hit next</p>}
      {unknown ? (
        <p className="quiet">The balls so far in this over were not recorded.</p>
      ) : (
        <ol className="balls">
          {thisOver.map((ball, i) => (
            <li key={i} className={`ball ${ballKind(ball)}`}>
              {ballText(ball)}
            </li>
          ))}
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

/** The classes for the colour and size of a ball. */
function ballKind(ball: BallEvent) {
  const colour = ballColour(ball);
  return ballText(ball).length > 2 ? `${colour} small` : colour;
}

/** One innings under a bar in the team's colour: the scorecard and every over. */
function InningsPanel({
  innings,
  bowlers,
  short,
  playing,
}: {
  innings: InningsView;
  bowlers: string;
  short: (name: string) => string;
  playing: boolean;
}) {
  // Only the first value counts, so nothing closes by itself while somebody is reading.
  const [open] = useState(playing);
  const named = isNamed(innings);
  if (!named && innings.overs.length === 0) return null;
  return (
    <details className="innings" open={open} style={teamStyle(innings.team)}>
      <summary>
        <h2>{innings.team}</h2>
        <span>
          <strong>{scoreText(innings)}</strong> ({formatOvers(innings.balls)})
        </span>
      </summary>
      {named && <Scorecard innings={innings} bowlers={bowlers} short={short} />}
      <Overs innings={innings} startsOpen={playing || !named} />
    </details>
  );
}

function Overs({ innings, startsOpen }: { innings: InningsView; startsOpen: boolean }) {
  const [open] = useState(startsOpen);
  if (innings.overs.length === 0) return null;
  return (
    <details className="panel earlier" open={open}>
      <summary>
        <h3>Over by over</h3>
      </summary>
      <table>
        <thead>
          <tr>
            <th scope="col">Over</th>
            <th scope="col">Balls</th>
            <th scope="col">Runs</th>
            <th scope="col">Score</th>
          </tr>
        </thead>
        <tbody>
          {innings.overs.toReversed().map(({ number, runs, balls, total }) => (
            <tr key={number}>
              <th scope="row">{number}</th>
              <td>
                {balls ? (
                  <ol className="over-balls">
                    {balls.map((ball, i) => (
                      <li key={i} className={ballKind(ball)}>
                        {ballText(ball)}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <span className="quiet">Not recorded</span>
                )}
              </td>
              <td>{runs}</td>
              <td>
                {total.runs}/{total.wickets}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
