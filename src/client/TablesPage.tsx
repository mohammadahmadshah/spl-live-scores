import type { TablesResponse } from '../shared/api';
import { formatNetRunRate, type Standing } from '../shared/standings';
import { TeamName } from './HomePage';
import { Footer, MessagePage, SampleNotice, SiteBar } from './Page';
import { useApi } from './useApi';

/** The top two of each group go through to the Super 8. */
const QUALIFYING = 2;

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
            The top two in each group reach the Super 8. Only confirmed results count. Teams level
            on points are ranked by net run rate.
          </p>
        </div>
        {data.tables.map(({ group, standings }) => (
          <GroupTable key={group} group={group} standings={standings} />
        ))}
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

function GroupTable({ group, standings }: { group: string; standings: Standing[] }) {
  return (
    <table className="group-table">
      <caption>Group {group}</caption>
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
