import { Fragment, useId, useState } from 'react';
import type { InningsView } from '../../shared/match';
import {
  type BattingEntry,
  type BowlingEntry,
  type CardEvent,
  formatOvers,
  parseOvers,
} from '../../shared/scoring';
import { Form } from '../form';

type Batter = {
  name: string;
  runs: string;
  balls: string;
  fours: string;
  sixes: string;
  how: string;
  fielder: string;
  bowler: string;
};
type Bowler = { name: string; overs: string; runs: string; wickets: string };
const NEW_BATTER: Batter = {
  name: '',
  runs: '',
  balls: '',
  fours: '',
  sixes: '',
  how: 'not out',
  fielder: '',
  bowler: '',
};
const NEW_BOWLER: Bowler = { name: '', overs: '', runs: '', wickets: '' };
const HOW = ['not out', 'out', 'bowled', 'caught', 'lbw', 'run out', 'stumped', 'hit wicket'];
/** Who else belongs to a dismissal. */
const FIELDER_LABELS: Record<string, string> = {
  caught: 'Caught by',
  'run out': 'Run out by',
  stumped: 'Stumped by',
};
const HAS_FIELDER = Object.keys(FIELDER_LABELS);
const HAS_BOWLER = ['bowled', 'caught', 'lbw', 'stumped', 'hit wicket'];

const text = (value: number | null) => (value === null ? '' : String(value));
const maybe = (value: string) => (value.trim() === '' ? null : Number(value));

/** Types in a scorecard from the game's own scorecard screens. */
export function CardForm({
  innings,
  batting,
  bowling,
  onSave,
}: {
  innings: InningsView;
  batting: string[];
  bowling: string[];
  onSave: (card: CardEvent) => Promise<void>;
}) {
  const lists = useId();
  const [batters, setBatters] = useState<Batter[]>(() => [
    ...(innings.card?.batting ?? []).map((entry) => ({
      name: entry.name,
      runs: text(entry.runs),
      balls: text(entry.balls),
      fours: text(entry.fours),
      sixes: text(entry.sixes),
      how: entry.out ? (entry.howOut ?? 'out') : 'not out',
      fielder: entry.fielder ?? '',
      bowler: entry.bowler ?? '',
    })),
    NEW_BATTER,
  ]);
  const [bowlers, setBowlers] = useState<Bowler[]>(() => [
    ...(innings.card?.bowling ?? []).map((entry) => ({
      name: entry.name,
      overs: entry.balls === null ? '' : formatOvers(entry.balls),
      runs: text(entry.runs),
      wickets: text(entry.wickets),
    })),
    NEW_BOWLER,
  ]);
  // Keeps the last answer, but only if somebody gave one.
  const [complete, setComplete] = useState(!innings.card?.typedIn || innings.card.complete);

  /** Changes a row, and keeps one empty row at the end. */
  const edit = <T extends { name: string }>(rows: T[], i: number, change: Partial<T>, empty: T) => {
    const next = rows.map((row, at) => (at === i ? { ...row, ...change } : row));
    return next.at(-1)?.name && next.length < 11 ? [...next, empty] : next;
  };

  const save = () => {
    const nameless = [...batters, ...bowlers].some(
      ({ name, ...row }) => !name.trim() && Object.values(row).some((v) => v && v !== 'not out'),
    );
    if (nameless) throw new Error('A row has figures but no name. Add the name or clear the row.');
    return onSave({
      type: 'card',
      complete,
      batting: batters
        .filter((row) => row.name.trim())
        .map(
          (row): BattingEntry => ({
            name: row.name.trim(),
            runs: maybe(row.runs),
            balls: maybe(row.balls),
            fours: maybe(row.fours),
            sixes: maybe(row.sixes),
            out: row.how !== 'not out',
            ...(row.how !== 'not out' && row.how !== 'out' && { howOut: row.how }),
            ...(HAS_FIELDER.includes(row.how) &&
              row.fielder.trim() && { fielder: row.fielder.trim() }),
            ...(HAS_BOWLER.includes(row.how) && row.bowler.trim() && { bowler: row.bowler.trim() }),
          }),
        ),
      bowling: bowlers
        .filter((row) => row.name.trim())
        .map(
          (row): BowlingEntry => ({
            name: row.name.trim(),
            balls: row.overs.trim() ? parseOvers(row.overs) : null,
            runs: maybe(row.runs),
            wickets: maybe(row.wickets),
          }),
        ),
    });
  };

  const cell = (label: string, value: string, set: (value: string) => void, pattern = '\\d*') => (
    <td data-label={label}>
      <input
        aria-label={label}
        inputMode={label === 'Overs' ? 'decimal' : 'numeric'}
        pattern={pattern}
        autoComplete="off"
        value={value}
        onChange={(event) => set(event.target.value)}
      />
    </td>
  );
  const nameCell = (value: string, list: string, set: (value: string) => void) => (
    <td>
      <input
        aria-label="Name"
        list={`${lists}${list}`}
        maxLength={40}
        autoComplete="off"
        value={value}
        onChange={(event) => set(event.target.value)}
      />
    </td>
  );

  const who = (label: string, value: string, set: (value: string) => void) => (
    <label>
      {label}
      <input
        list={`${lists}bowl`}
        maxLength={40}
        autoComplete="off"
        value={value}
        onChange={(event) => set(event.target.value)}
      />
    </label>
  );

  return (
    <Form submit="Save scorecard" onSubmit={save}>
      <datalist id={`${lists}bat`}>
        {batting.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <datalist id={`${lists}bowl`}>
        {bowling.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="card-entry">
        <table>
          <thead>
            <tr>
              <th scope="col">Batter</th>
              <th scope="col">R</th>
              <th scope="col">B</th>
              <th scope="col">4s</th>
              <th scope="col">6s</th>
              <th scope="col">Out</th>
            </tr>
          </thead>
          <tbody>
            {batters.map((row, i) => {
              const set = (change: Partial<Batter>) =>
                setBatters(edit(batters, i, change, NEW_BATTER));
              return (
                <Fragment key={i}>
                  <tr>
                    {nameCell(row.name, 'bat', (name) => set({ name }))}
                    {cell('Runs', row.runs, (runs) => set({ runs }))}
                    {cell('Balls', row.balls, (balls) => set({ balls }))}
                    {cell('Fours', row.fours, (fours) => set({ fours }))}
                    {cell('Sixes', row.sixes, (sixes) => set({ sixes }))}
                    <td data-label="Out">
                      <select
                        aria-label="How out"
                        value={row.how}
                        onChange={(event) => set({ how: event.target.value })}
                      >
                        {[...new Set([...HOW, row.how])].map((how) => (
                          <option key={how}>{how}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                  {[...HAS_FIELDER, ...HAS_BOWLER].includes(row.how) && (
                    <tr className="card-who">
                      <td colSpan={6}>
                        <div>
                          {HAS_FIELDER.includes(row.how) &&
                            who(FIELDER_LABELS[row.how] ?? 'Fielder', row.fielder, (fielder) =>
                              set({ fielder }),
                            )}
                          {HAS_BOWLER.includes(row.how) &&
                            who('Bowler', row.bowler, (bowler) => set({ bowler }))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        <table>
          <thead>
            <tr>
              <th scope="col">Bowler</th>
              <th scope="col">O</th>
              <th scope="col">R</th>
              <th scope="col">W</th>
            </tr>
          </thead>
          <tbody>
            {bowlers.map((row, i) => {
              const set = (change: Partial<Bowler>) =>
                setBowlers(edit(bowlers, i, change, NEW_BOWLER));
              return (
                <tr key={i}>
                  {nameCell(row.name, 'bowl', (name) => set({ name }))}
                  {cell('Overs', row.overs, (overs) => set({ overs }), '\\d+(\\.[0-5])?')}
                  {cell('Runs', row.runs, (runs) => set({ runs }))}
                  {cell('Wickets', row.wickets, (wickets) => set({ wickets }))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="quiet">
        Leave a figure empty if you do not know it, and untick the box below. Write 0 if it was 0.
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={complete}
          onChange={(event) => setComplete(event.target.checked)}
        />
        Every batter and bowler is here
      </label>
    </Form>
  );
}
