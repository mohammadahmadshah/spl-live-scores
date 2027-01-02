import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { HomePage } from './HomePage';
import { MatchPage } from './MatchPage';
import { BackToAdmin, MessagePage } from './Page';
import { PlayerPage } from './PlayerPage';
import { StatsPage } from './StatsPage';
import { TablesPage } from './TablesPage';

// Most visitors never need it, so it is not part of what they download.
const AdminApp = lazy(() => import('./admin/AdminApp'));
const ScoreApp = lazy(() => import('./score/ScoreApp'));

function App() {
  const [, section] = window.location.pathname.split('/');
  const loading = <MessagePage title="Loading" />;
  if (section === 'admin') {
    return (
      <Suspense fallback={loading}>
        <AdminApp />
      </Suspense>
    );
  }
  return (
    <>
      <BackToAdmin />
      <Suspense fallback={loading}>{section === 'score' ? <ScoreApp /> : <PublicPage />}</Suspense>
    </>
  );
}

function PublicPage() {
  const { pathname } = window.location;
  const match = /^\/match\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (match) return <MatchPage id={match} />;
  // The server turns an encoded slash in a name into a real one.
  const [, section, team, ...rest] = pathname.split('/');
  const player = rest.join('/');
  if (section === 'player' && team && player) return <PlayerPage team={team} player={player} />;
  if (pathname === '/') return <HomePage />;
  if (section === 'table') return <TablesPage />;
  if (section === 'stats') return <StatsPage />;
  return (
    <MessagePage title="This page does not exist">
      <a href="/">See all matches</a>
    </MessagePage>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
