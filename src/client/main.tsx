import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { HomePage } from './HomePage';
import { MatchPage } from './MatchPage';
import { MessagePage } from './Page';
import { StatsPage } from './StatsPage';
import { TablesPage } from './TablesPage';

// Most visitors never need it, so it is not part of what they download.
const AdminApp = lazy(() => import('./admin/AdminApp'));
const ScoreApp = lazy(() => import('./score/ScoreApp'));

function App() {
  const match = /^\/match\/([^/]+)\/?$/.exec(window.location.pathname);
  if (match?.[1]) return <MatchPage id={match[1]} />;
  const [, section] = window.location.pathname.split('/');
  if (section === 'admin' || section === 'score') {
    return (
      <Suspense fallback={<MessagePage title="Loading" />}>
        {section === 'admin' ? <AdminApp /> : <ScoreApp />}
      </Suspense>
    );
  }
  if (window.location.pathname === '/') return <HomePage />;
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
