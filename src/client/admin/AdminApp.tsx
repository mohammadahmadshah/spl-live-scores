import './admin.css';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import type { AdminOverview } from '../../shared/updates';
import { markAdmin } from '../adminMark';
import { Field, Form } from '../form';
import { MessagePage, SampleNotice } from '../Page';
import { RequestError, request } from '../request';
import { MatchAdmin } from './MatchAdmin';
import { MatchesAdmin } from './MatchesAdmin';
import { ScorersAdmin } from './ScorersAdmin';
import { TeamsAdmin } from './TeamsAdmin';

const LINKS = [
  ['/admin', 'Matches'],
  ['/admin/teams', 'Teams'],
  ['/admin/scorers', 'Scorers'],
] as const;

export default function AdminApp() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [problem, setProblem] = useState<RequestError | null>(null);

  const reload = useCallback(async () => {
    try {
      setOverview(await request<AdminOverview>('GET', '/api/admin'));
      setProblem(null);
      markAdmin(true);
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      setProblem(error);
      if (error.status === 401) markAdmin(false);
    }
  }, []);
  useEffect(() => {
    document.title = 'Admin, SPL Live';
    void reload();
  }, [reload]);

  if (problem?.status === 401) return <SignIn onDone={reload} />;
  if (problem && !overview) {
    return (
      <MessagePage title="The admin page could not be loaded">
        <p>{problem.message}</p>
      </MessagePage>
    );
  }
  if (!overview) return <MessagePage title="Loading" />;

  const path = window.location.pathname.replace(/\/$/, '');
  const match = /^\/admin\/match\/(\d+)$/.exec(path)?.[1];
  let page: ReactNode;
  if (match) page = <MatchAdmin id={match} teams={overview.teams} />;
  else if (path === '/admin') page = <MatchesAdmin teams={overview.teams} />;
  else if (path === '/admin/teams') page = <TeamsAdmin teams={overview.teams} onChange={reload} />;
  else if (path === '/admin/scorers') {
    page = <ScorersAdmin sources={overview.sources} onChange={reload} />;
  } else page = <p>This page does not exist.</p>;

  const waiting = overview.sources.filter((source) => source.status === 'requested').length;
  return (
    <>
      {overview.sample && <SampleNotice />}
      <header className="plain-header">
        <nav className="bar" aria-label="Admin">
          <a className="brand" href="/admin">
            SPL Live admin
          </a>
          <ul>
            {LINKS.map(([href, name]) => (
              <li key={href}>
                <a href={href} aria-current={path === href ? 'page' : undefined}>
                  {name}
                  {name === 'Scorers' && waiting > 0 && (
                    <span className="count">
                      {waiting}
                      <span className="visually-hidden"> waiting</span>
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="admin">{page}</main>
      <footer className="footer admin-footer">
        <a href={match ? `/match/${match}` : '/'}>View the public site</a>
        <button
          type="button"
          className="button plain"
          onClick={() => request('POST', '/api/admin/logout', {}).then(reload, reload)}
        >
          Sign out
        </button>
      </footer>
    </>
  );
}

function SignIn({ onDone }: { onDone: () => Promise<void> }) {
  const [password, setPassword] = useState('');
  return (
    <MessagePage title="Admin">
      <Form
        submit="Sign in"
        onSubmit={async () => {
          await request('POST', '/api/admin/login', { password });
          await onDone();
        }}
      >
        <Field label="Password">
          {(id) => (
            <input
              id={id}
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
        </Field>
      </Form>
    </MessagePage>
  );
}
