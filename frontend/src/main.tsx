import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import { reportError } from './lib/reportError';
import './index.css';
import './design.css';

// A tab left open during an update asks for page files that are gone: load the new version, once
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('reloaded-for-update'));
  if (Date.now() - last < 10_000) return;
  sessionStorage.setItem('reloaded-for-update', String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

window.addEventListener('error', (event) => reportError(event.error));
window.addEventListener('unhandledrejection', (event) => reportError(event.reason));

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
