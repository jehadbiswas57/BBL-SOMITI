import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './components/common/AppErrorBoundary.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  } else {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      try {
        const key = 'bbl_sw_last_reload_ts';
        const lastReload = Number(sessionStorage.getItem(key) || '0');
        const now = Date.now();
        if (now - lastReload < 15000) return;
        sessionStorage.setItem(key, String(now));
      } catch {
        // Ignore storage restrictions
      }
      refreshing = true;
      window.location.reload();
    });

    if ('caches' in window) {
      caches.delete('html-navigation-cache').catch(() => {});
    }
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) =>
        Promise.all(
          regs.map(async (r) => {
            if (r.waiting) {
              r.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
            await r.update();
          })
        )
      )
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
