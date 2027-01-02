import { useState } from 'react';
import type { StatsResponse } from '../shared/api';
import { type BattingStats, type BowlingStats, type PlayerStats, sortBy } from '../shared/stats';
import { oversText } from '../shared/text';
import { Footer, MessagePage, NotConfirmed, SampleNotice, SiteBar } from './Page';
import { PlayerLink } from './PlayerLink';
import { teamStyle } from './teams';
import { useApi } from './useApi';

type Column<T> = {
  short: string;
  long: string;
  value: (row: T) => number | null;
  show?: (row: T) => string;
  /** For economy and averages of bowlers, where less is better. */
  lowIsBest?: boolean;
};

const fixed = (digits: number) => (value: number | null) => value?.toFixed(digits) ?? '-';

const BATTING: Column<BattingStats>[] = [
  { short: 'Runs', long: 'Runs', value: (row) => row.runs },
  {
    short: 'Avg',
    long: 'Average',
    value: (row) => row.average,
    show: (row) => fixed(1)(row.average),
  },
  {
    short: 'SR',
    long: 'Strike rate',
    value: (row) => row.strikeRate,
    show: (row) => fixed(1)(row.strikeRate),
  },
  {
    short: 'HS',
    long: 'Highest score',
    value: (row) => (row.highest === null ? null : row.highest + (row.highestNotOut ? 0.5 : 0)),
    show: (row) => (row.highest === null ? '-' : `${row.highest}${row.highestNotOut ? '*' : ''}`),
  },
  { short: 'Mat', long: 'Matches', value: (row) => row.matches },
  { short: 'Balls', long: 'Balls faced', value: (row) => row.balls },
  { short: '4s', long: 'Fours', value: (row) => row.fours },
  { short: '6s', long: 'Sixes', value: (row) => row.sixes },
  { short: '50s', long: 'Fifties', value: (row) => row.fifties },
  { short: '100s', long: 'Hundreds', value: (row) => row.hundreds },
];

const BOWLING: Column<BowlingStats>[] = [
  { short: 'Wkts', long: 'Wickets', value: (row) => row.wickets },
  {
    short: 'Econ',
    long: 'Runs per over',
    value: (row) => row.economy,
    show: (row) => fixed(2)(row.economy),
    lowIsBest: true,
  },
  {
    short: 'Avg',
    long: 'Average',
    value: (row) => row.average,
    show: (row) => fixed(1)(row.average),
    lowIsBest: true,
  },
  {
    short: 'Best',
    long: 'Best figures',
    value: (row) => row.best && row.best.wickets - row.best.runs / 1000,
    show: (row) => (row.best ? `${row.best.wickets}/${row.best.runs}` : '-'),
  },
  { short: 'Mat', long: 'Matches', value: (row) => row.matches },
  {
    short: 'Overs',
    long: 'Overs',
    value: (row) => row.balls,
    show: (row) => oversText(row.balls),
  },
  { short: 'Runs', long: 'Runs conceded', value: (row) => row.runs, lowIsBest: true },
  { short: '5w', long: 'Five wickets in an innings', value: (row) => row.fiveWickets },
];

export function StatsPage() {
  const { data, failed } = useApi<StatsResponse>('/api/stats', 300);
  const [bowling, setBowling] = useState(window.location.hash === '#bowling');
  const [team, setTeam] = useState('');
  if (!data) {
    return failed ? (
      <MessagePage title="The stats could not be loaded">
        <p>Check your connection. This page keeps trying.</p>
      </MessagePage>
    ) : (
      <MessagePage title="Loading the stats" />
    );
  }
  const { stats } = data;
  const teams = [...new Set([...stats.batting, ...stats.bowling].map((row) => row.team))].sort();
  const mine = <T extends { team: string }>(rows: T[]) =>
    team ? rows.filter((row) => row.team === team) : rows;
  const rows: object[] = bowling ? mine(stats.bowling) : mine(stats.batting);
  const dashes = rows.some((row) => Object.values(row).includes(null));
  const choose = (next: boolean) => {
    setBowling(next);
    window.history.replaceState(null, '', next ? '#bowling' : '#batting');
  };

  return (
    <>
      {data.sample && <SampleNotice />}
      <header className="plain-header">
        <SiteBar />
      </header>
      <main className="stats">
        <div className="tables-intro">
          <h1>Player stats</h1>
          <p>{coverage(stats)}</p>
          <NotConfirmed matches={data.unconfirmed} />
          {dashes && (
            <p>
              A dash means that a figure is not known for every match, or cannot be worked out, such
              as an average without a {bowling ? 'wicket' : 'dismissal'}.
            </p>
          )}
        </div>
        <div className="stats-tools">
          <div className="switch">
            <button type="button" aria-pressed={!bowling} onClick={() => choose(false)}>
              Batting
            </button>
            <button type="button" aria-pressed={bowling} onClick={() => choose(true)}>
              Bowling
            </button>
          </div>
          <label>
            Team
            <select value={team} onChange={(event) => setTeam(event.target.value)}>
              <option value="">All</option>
              {teams.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        {bowling ? (
          <StatsTable key="bowling" title="Bowling" rows={mine(stats.bowling)} columns={BOWLING} />
        ) : (
          <StatsTable key="batting" title="Batting" rows={mine(stats.batting)} columns={BATTING} />
        )}
      </main>
      <Footer />
    </>
  );
}

function coverage({ matches, withCards, complete }: PlayerStats) {
  if (matches === 0) return 'The stats fill in once the first match is finished.';
  const from = `From ${withCards} of ${matches} finished ${matches === 1 ? 'match' : 'matches'}.`;
  return complete === withCards
    ? from
    : `${from} ${complete} ${complete === 1 ? 'has' : 'have'} a complete scorecard. Players in the others have no batting average.`;
}

function StatsTable<T extends { player: string; team: string }>({
  title,
  rows,
  columns,
}: {
  title: string;
  rows: T[];
  columns: Column<T>[];
}) {
  const [sort, setSort] = useState({ index: 0, reversed: false });
  const column = columns[sort.index] as Column<T>;
  const ascending = Boolean(column.lowIsBest) !== sort.reversed;
  const sorted = sortBy(rows, column.value, ascending);
  if (rows.length === 0) return <p className="panel">No player figures yet.</p>;
  return (
    <div className="stats-scroll">
      <table className="stats-table">
        <caption className="visually-hidden">{title}</caption>
        <thead>
          <tr>
            <th scope="col">Player</th>
            {columns.map(({ short, long }, i) => (
              <th
                key={short}
                scope="col"
                aria-sort={i === sort.index ? (ascending ? 'ascending' : 'descending') : undefined}
              >
                <button
                  type="button"
                  title={long}
                  aria-label={`${long}, sort`}
                  onClick={() =>
                    setSort((old) => ({ index: i, reversed: old.index === i && !old.reversed }))
                  }
                >
                  {short}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={`${row.team} ${row.player}`} style={teamStyle(row.team)}>
              <th scope="row">
                <PlayerLink team={row.team} name={row.player} />
                <span className="quiet">{row.team}</span>
              </th>
              {columns.map(({ short, value, show }, i) => (
                <td key={short} className={i === sort.index ? 'sorted' : undefined}>
                  {show ? show(row) : (value(row) ?? '-')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
