import { useEffect } from 'react';
import type { PlayerResponse } from '../shared/api';
import type { Fielding, PlayerMatch } from '../shared/stats';
import { countText, oversText, situationText } from '../shared/text';
import { roundName } from '../shared/tournament';
import { Footer, MessagePage, NotConfirmed, SampleNotice, SiteBar } from './Page';
import { teamStyle } from './teams';
import { useApi } from './useApi';

type Figure = [label: string, value: string | number | null];

/** `team` and `player` are still encoded, the way they are in the address. */
export function PlayerPage({ team, player }: { team: string; player: string }) {
  const { data, failed, notFound } = useApi<PlayerResponse>(`/api/players/${team}/${player}`, 300);
  const name = data?.player.name;
  useEffect(() => {
    if (name) document.title = `${name}, SPL Live`;
  }, [name]);

  if (notFound) {
    return (
      <MessagePage title="No figures for this player yet">
        <p>They appear here once a match they played in has finished.</p>
        <a href="/stats">See all player stats</a>
      </MessagePage>
    );
  }
  if (!data) {
    return failed ? (
      <MessagePage title="The player could not be loaded">
        <p>Check your connection. This page keeps trying.</p>
      </MessagePage>
    ) : (
      <MessagePage title="Loading the player" />
    );
  }

  const { batting, bowling, fielding, matches, team: teamName } = data.player;
  const fixed = (value: number | null, digits: number) => value?.toFixed(digits) ?? null;
  const highest = batting?.highest ?? null;
  const fielded = Object.values(fielding).some((count) => count > 0);
  return (
    <>
      {data.sample && <SampleNotice />}
      <header className="score-header" style={teamStyle(teamName)}>
        <div className="score-top">
          <SiteBar />
        </div>
        <div className="player-title">
          <h1>{name}</h1>
          <p>{teamName}</p>
        </div>
      </header>
      <main className="match-body" style={teamStyle(teamName)}>
        <div className="match-main">
          {batting && (
            <Figures
              title="Batting"
              figures={[
                ['Runs', batting.runs],
                ['Strike rate', fixed(batting.strikeRate, 1)],
                ['Highest', highest === null ? null : score(highest, batting.highestNotOut)],
                ['Average', fixed(batting.average, 1)],
                ['Innings', batting.innings],
                ['Balls', batting.balls],
                ['Fours', batting.fours],
                ['Sixes', batting.sixes],
              ]}
            />
          )}
          {bowling && (
            <Figures
              title="Bowling"
              figures={[
                ['Wickets', bowling.wickets],
                ['Economy', fixed(bowling.economy, 2)],
                ['Best', bowling.best && `${bowling.best.wickets}/${bowling.best.runs}`],
                ['Average', fixed(bowling.average, 1)],
                ['Overs', oversText(bowling.balls)],
                ['Runs', bowling.runs],
              ]}
            />
          )}
          {fielded && (
            <Figures
              title="Fielding"
              figures={[
                ['Catches', fielding.catches],
                ['Stumpings', fielding.stumpings],
                ['Run outs', fielding.runOuts],
              ]}
            >
              Counts only the wickets where somebody entered the fielder.
            </Figures>
          )}
        </div>
        <div className="match-side">
          <section className="panel">
            <h2>Matches</h2>
            {matches.length === 0 && <p>No finished match with figures yet.</p>}
            <ul className="player-matches">
              {matches.map((entry) => (
                <MatchLine key={entry.match.id} team={teamName} {...entry} />
              ))}
            </ul>
            <NotConfirmed matches={data.unconfirmed} />
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}

const score = (runs: number | null, notOut: boolean) => `${runs ?? '-'}${notOut ? '*' : ''}`;

function Figures({
  title,
  figures,
  children,
}: {
  title: string;
  figures: Figure[];
  children?: string;
}) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      <dl className="figures">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value ?? '-'}</dd>
          </div>
        ))}
      </dl>
      {children && <p className="quiet">{children}</p>}
    </section>
  );
}

const fieldingText = ({ catches, stumpings, runOuts }: Fielding) =>
  [
    catches > 0 && countText(catches, 'catch', 'catches'),
    stumpings > 0 && countText(stumpings, 'stumping'),
    runOuts > 0 && countText(runOuts, 'run out'),
  ].filter((text) => text !== false);

function MatchLine({
  team,
  match,
  batting,
  notOut,
  bowling,
  fielding,
}: PlayerMatch & { team: string }) {
  const opponent = match.teams.find((name) => name !== team);
  const figures = [
    batting && `${score(batting.runs, notOut)} (${batting.balls ?? '-'})`,
    bowling && `${bowling.wickets ?? '-'}/${bowling.runs ?? '-'}`,
    ...fieldingText(fielding),
  ].filter(Boolean);
  return (
    <li>
      <a href={`/match/${match.id}`}>v {opponent}</a>
      <strong>{figures.join(', ')}</strong>
      <span className="quiet">
        {roundName(match)}. {situationText(match)}
      </span>
    </li>
  );
}
