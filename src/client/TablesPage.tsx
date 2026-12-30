import type { TablesResponse } from '../shared/api';
import { formatNetRunRate } from '../shared/standings';
import { scoreText, situationText } from '../shared/text';
import { QUALIFYING, roundName, type Table, type Tie } from '../shared/tournament';
import { TeamName } from './HomePage';
import { Footer, MessagePage, NotConfirmed, SampleNotice, SiteBar } from './Page';
import { useApi } from './useApi';

export function TablesPage() {
  const { data, failed } = useApi<TablesResponse>('/api/tables', 60);
  if (!data) {
    return failed ? (
      <MessagePage title="The tables could not be loaded">
        <p>Check your connection. This page keeps trying.</p>
      </MessagePage>
    ) : (
      <MessagePage title="Loading the tables" />
    );
  }
  const knockouts = <Knockouts ties={data.knockouts} />;
  // Whatever is being played comes first.
  const started = data.knockouts.some(({ match }) => match);
  return (
    <>
      {data.sample && <SampleNotice />}
      <header className="plain-header">
        <SiteBar />
      </header>
      {failed && (
        <p className="notice" role="status">
          No connection. These are the last tables we received.
        </p>
      )}
      <main className="tables">
        <div className="tables-intro">
          <h1>Points table</h1>
          <p>
            The top two in each group reach the Super 8, and the top two there reach the
            semi-finals. Teams level on points are ranked by net run rate.
          </p>
          <NotConfirmed matches={data.unconfirmed} />
        </div>
        {started && knockouts}
        {data.tables.map((table) => (
          <GroupTable key={roundName(table)} table={table} />
        ))}
        {!started && knockouts}
      </main>
      <Footer />
    </>
  );
}

const COLUMNS = [
  ['P', 'Played'],
  ['W', 'Won'],
  ['L', 'Lost'],
  ['NR', 'No result'],
  ['NRR', 'Net run rate'],
  ['Pts', 'Points'],
] as const;

function Knockouts({ ties }: { ties: Tie[] }) {
  return (
    <section className="knockouts" aria-labelledby="knockouts">
      <h2 id="knockouts">Knockouts</h2>
      <ol>
        {ties.map((tie) => (
          <li key={tie.name}>
            <h3>{tie.name}</h3>
            <TieRows tie={tie} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function TieRows({ tie: { sides, match } }: { tie: Tie }) {
  const rows = sides.map(({ team, from }) => {
    const innings = match?.innings.find((entry) => entry.team === team);
    const won = team !== null && match?.result?.team === team;
    return (
      <span key={team ?? from} className={won ? 'side winner' : 'side'}>
        {team ? <TeamName team={team} /> : <span className="quiet">{from}</span>}
        {innings && <span>{scoreText(innings)}</span>}
      </span>
    );
  });
  if (!match) return <div className="tie">{rows}</div>;
  const situation = situationText(match);
  return (
    <a className="tie" href={`/match/${match.id}`}>
      {rows}
      {situation && <span className="quiet">{situation}</span>}
    </a>
  );
}

function GroupTable({ table }: { table: Table }) {
  const { standings } = table;
  return (
    <table className="group-table">
      <caption>{roundName(table)}</caption>
      <thead>
        <tr>
          <th scope="col">Team</th>
          {COLUMNS.map(([short, long]) => (
            <th key={short} scope="col">
              <abbr title={long}>{short}</abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {standings.map((row, i) => (
          <tr key={row.team} className={i === QUALIFYING ? 'cut' : undefined}>
            <th scope="row">
              <a href={`/?team=${encodeURIComponent(row.team)}`}>
                <TeamName team={row.team} />
              </a>
            </th>
            <td>{row.played}</td>
            <td>{row.won}</td>
            <td>{row.lost}</td>
            <td>{row.noResult}</td>
            <td>{formatNetRunRate(row.netRunRate)}</td>
            <td className="points">{row.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
