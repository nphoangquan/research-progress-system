import api from './axios';

const MAX_PER_PAGE = 5;
const reported = new Set<string>();

/** Sends an error of our own code to the server's log. Needs a login: the log is not for strangers. */
export const reportError = (error: unknown) => {
  const token = localStorage.getItem('token');
  // Failed requests are for the server to log
  if (!token || !(error instanceof Error) || 'isAxiosError' in error) return;
  // Without our address in it, it came from a browser extension
  if (!error.stack?.includes(window.location.origin)) return;
  if (reported.size >= MAX_PER_PAGE || reported.has(error.stack)) return;
  reported.add(error.stack);

  // Not through axios: a failure here must not show a message or log anyone out
  void fetch(`${api.defaults.baseURL}/client-errors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      name: error.name.slice(0, 100),
      message: error.message.slice(0, 1000),
      stack: error.stack.slice(0, 5000),
      path: window.location.pathname.slice(0, 500),
    }),
    keepalive: true,
  }).catch(() => {});
};
