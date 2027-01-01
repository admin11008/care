import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { CareProvider } from './context/CareContext';
import { isChunkLoadError, reloadOnceForNewDeploy } from './utils/lazyWithRetry';

// Automatically recover once if Vite hits a stale lazy chunk right after a deploy
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadOnceForNewDeploy();
});

window.addEventListener('unhandledrejection', (event) => {
  if (isChunkLoadError(event.reason)) {
    reloadOnceForNewDeploy();
  }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CareProvider>
      <App />
    </CareProvider>
  </StrictMode>
);
