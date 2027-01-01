import { useState } from 'react';
import type { SourceView } from '../../shared/updates';
import { Field, Form, Problem, useAction } from '../form';
import { request } from '../request';

type Props = { sources: SourceView[]; onChange: () => Promise<void> };
type Added = { source: SourceView; token: string };

/** The key goes after a #, which browsers never send to a server or a link preview. */
const linkFor = (token: string) => `${window.location.origin}/score#${token}`;

export function ScorersAdmin({ sources, onChange }: Props) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<SourceView['kind']>('scorer');
  const [added, setAdded] = useState<Added | null>(null);
  const waiting = sources.filter((source) => source.status === 'requested');
  const active = sources.filter((source) => source.status === 'active');
  const off = sources.filter((source) => source.status === 'off');

  return (
    <>
      <h1>Scorers</h1>
      {waiting.length > 0 && (
        <section>
          <h2>Asking to score</h2>
          <p>
            They typed these names themselves, and could have typed someone else's. Ask each person
            on SPL for the code on their screen, and approve the request with that code.
          </p>
          <List sources={waiting} scorers={active} onChange={onChange} />
        </section>
      )}
      <section className="panel">
        <h2>Add a scorer</h2>
        <Form
          submit="Create link"
          onSubmit={async () => {
            setAdded(await request<Added>('POST', '/api/admin/sources', { name, kind }));
            setName('');
            await onChange();
          }}
        >
          <div className="two">
            <Field label="Name">
              {(id) => (
                <input id={id} required value={name} onChange={(e) => setName(e.target.value)} />
              )}
            </Field>
            <Field label="Type">
              {(id) => (
                <select
                  id={id}
                  value={kind}
                  onChange={(event) => setKind(event.target.value as SourceView['kind'])}
                >
                  <option value="scorer">A person</option>
                  <option value="reader">A stream reader</option>
                </select>
              )}
            </Field>
          </div>
        </Form>
        {added && <NewLink added={added} />}
      </section>
      {active.length > 0 && (
        <section>
          <h2>Can score</h2>
          <List sources={active} onChange={onChange} />
        </section>
      )}
      {off.length > 0 && (
        <section>
          <h2>Switched off</h2>
          <List sources={off} onChange={onChange} />
        </section>
      )}
    </>
  );
}

function NewLink({ added: { source, token } }: { added: Added }) {
  const [copied, setCopied] = useState(false);
  const value = source.kind === 'scorer' ? linkFor(token) : token;
  return (
    <div className="new-link" role="status">
      <p>
        {source.kind === 'scorer'
          ? `Send this link to ${source.name}.`
          : 'The key for this reader.'}{' '}
        It is only shown now. Anyone who has it can score.
      </p>
      <input readOnly value={value} aria-label="Private link" onFocus={(e) => e.target.select()} />
      <button
        type="button"
        className="button"
        onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true))}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

const sameName = (a: SourceView, b: SourceView) => a.name.toLowerCase() === b.name.toLowerCase();

function List({ sources, scorers = [], onChange }: Props & { scorers?: SourceView[] }) {
  const { busy, error, run } = useAction();
  const set = (source: SourceView, status: 'active' | 'off') =>
    run(async () => {
      await request('PUT', `/api/admin/sources/${source.id}`, { status });
      await onChange();
    });
  return (
    <>
      <Problem error={error} />
      <ul className="admin-list">
        {sources.map((source) => (
          <li key={source.id} className="source">
            <span>
              <strong>{source.name}</strong>
              {source.kind === 'reader' && <span className="quiet"> Stream reader</span>}
              {source.status === 'requested' && (
                <span className="quiet">
                  {' '}
                  Code {source.code}, not checked.
                  {scorers.some((scorer) => sameName(scorer, source)) &&
                    ' Someone with this name can already score.'}
                </span>
              )}
            </span>
            <span className="buttons">
              {source.status !== 'active' && (
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => set(source, 'active')}
                >
                  {source.status === 'requested' ? 'Approve' : 'Switch on'}
                </button>
              )}
              {source.status !== 'off' && (
                <button
                  type="button"
                  className="button plain"
                  disabled={busy}
                  onClick={() => set(source, 'off')}
                >
                  {source.status === 'requested' ? 'Decline' : 'Switch off'}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
