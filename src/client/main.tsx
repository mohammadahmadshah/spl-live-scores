import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HomePage } from './HomePage';
import { MatchPage } from './MatchPage';
import { MessagePage } from './Page';
import { TablesPage } from './TablesPage';

function App() {
  const match = /^\/match\/([^/]+)\/?$/.exec(window.location.pathname);
  if (match?.[1]) return <MatchPage id={match[1]} />;
  if (window.location.pathname === '/') return <HomePage />;
  if (/^\/table\/?$/.test(window.location.pathname)) return <TablesPage />;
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
