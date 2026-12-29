import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MatchPage } from './MatchPage';
import { MessagePage } from './Page';

function App() {
  const match = /^\/match\/([^/]+)\/?$/.exec(window.location.pathname);
  if (match?.[1]) return <MatchPage id={match[1]} />;
  // The home page is #8.
  return <MessagePage title="SPL Live" />;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
