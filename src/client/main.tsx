import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

// Placeholder. Real screens wait for the approved design (#2).
createRoot(root).render(
  <StrictMode>
    <h1>SPL Live</h1>
    <p>Nothing here yet.</p>
  </StrictMode>,
);
