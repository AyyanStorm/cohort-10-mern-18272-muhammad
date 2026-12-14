import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App.jsx';
import { initTheme } from './utils/theme.js';
import './styles.css';

// The inline script in index.html has already set data-theme before paint;
// this re-applies the stored choice and starts watching the OS preference.
initTheme();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
