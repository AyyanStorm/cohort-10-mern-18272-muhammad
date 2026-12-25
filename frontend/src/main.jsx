import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App.jsx';
import ShaderBackdrop from './components/ShaderBackdrop.jsx';
import { isNativeShell } from './utils/nativePlatform.js';
import { initTheme } from './utils/theme.js';
import './styles.css';

// The inline script in index.html has already set data-theme before paint;
// this re-applies the stored choice and starts watching the OS preference.
initTheme();

// Register the app-shell service worker in production builds. It only caches
// static same-origin assets; note data stays in the user-scoped offline store.
// Plain-HTTP origins (other than localhost) are not secure contexts, so
// registration is skipped there without surfacing an error.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline app shell unavailable in this browser/origin.
    });
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ShaderBackdrop />
    <App />
  </StrictMode>,
);

// Native shell behaviour (back button, status bar, splash, live version) is
// loaded lazily so the web bundle stays free of native plugins.
if (isNativeShell()) {
  import('./utils/nativeShell.js')
    .then(({ initNativeShell }) => initNativeShell())
    .catch(() => {});
}
