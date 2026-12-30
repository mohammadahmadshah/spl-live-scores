import { Fragment, type ReactNode } from 'react';
import type { MatchName } from '../shared/match';
import { isMarkedAdmin } from './adminMark';

const LINKS = [
  ['/', 'Matches'],
  ['/table', 'Table'],
  ['/stats', 'Stats'],
] as const;

export function SiteBar() {
  return (
    <nav className="bar" aria-label="Main">
      <a className="brand" href="/">
        SPL Live
      </a>
      <ul>
        {LINKS.map(([href, name]) => (
          <li key={href}>
            <a href={href} aria-current={window.location.pathname === href ? 'page' : undefined}>
              {name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** For an admin outside the admin area. A match leads to the same match in there. */
export function BackToAdmin() {
  const { pathname } = window.location;
  if (!isMarkedAdmin()) return null;
  const id = /^\/(?:match|score)\/(\d+)/.exec(pathname)?.[1];
  return (
    <a className="back-to-admin" href={id ? `/admin/match/${id}` : '/admin'}>
      Back to admin
    </a>
  );
}

export function SampleNotice() {
  return <p className="notice">Sample data. None of these matches or scores are real.</p>;
}

/** More names than this push the page down too far. */
const MOST_NAMES = 4;

/** Says which results count but may still be corrected. */
export function NotConfirmed({ matches }: { matches: MatchName[] }) {
  if (matches.length === 0) return null;
  if (matches.length > MOST_NAMES) {
    return (
      <p>
        Includes {matches.length} results not confirmed yet. They are marked under{' '}
        <a href="/">Matches</a>.
      </p>
    );
  }
  return (
    <p>
      Includes {matches.length === 1 ? 'a result' : 'results'} not confirmed yet:{' '}
      {matches.map(({ id, teams }, i) => (
        <Fragment key={id}>
          {i > 0 && ', '}
          <a href={`/match/${id}`}>{teams.join(' v ')}</a>
        </Fragment>
      ))}
      .
    </p>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <p>
        SPL Live is in beta. Scores may be late or wrong. Results and standings are decided on
        splgaming.com, and nothing here can be used in a dispute.
      </p>
    </footer>
  );
}

/** A page with nothing to show yet: loading, missing or offline. */
export function MessagePage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <header className="plain-header">
        <SiteBar />
      </header>
      <main className="message">
        <h1>{title}</h1>
        {children}
      </main>
      <Footer />
    </>
  );
}
