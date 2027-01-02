import * as Sentry from '@sentry/node';

const REPEAT_AFTER_MS = 60 * 60 * 1000;
const lastSent = new Map<string, number>();

/**
 * Error messages can quote what people typed. Prisma's even hold the whole query, so of those only
 * the first and the last line stay: which call failed, and why.
 */
const clean = (message: string) => {
  const lines = message.trim().split('\n');
  const text = /invocation/.test(lines[0]!) && lines.length > 1 ? [lines[0], lines.at(-1)] : lines;
  return text
    .join('\n')
    .replace(/[^\s<>"'`(]+@[^\s<>"'`)]+/g, '[email]')
    .replace(/"[^"]*"/g, '"…"');
};

/** Sends the errors in the log to Sentry too. Without SENTRY_DSN nothing leaves the server. */
export function startErrorTracking(): void {
  if (!process.env.SENTRY_DSN) return;
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV ?? 'development',
    // The default ones add requests, console lines and the machine's details
    defaultIntegrations: false,
    integrations: [Sentry.linkedErrorsIntegration()],
    dataCollection: { hostName: false },
    beforeSend: (event) => {
      const errors = event.exception?.values ?? [];
      for (const error of errors) error.value = clean(error.value ?? '');

      // A database that is down fails many times a minute, and the free plan counts every event
      const key = errors.map((error) => `${error.type}: ${error.value}`).join('\n');
      const now = Date.now();
      if (now - (lastSent.get(key) ?? 0) < REPEAT_AFTER_MS) return null;
      if (lastSent.size >= 1000) lastSent.clear();
      lastSent.set(key, now);
      return event;
    },
  });
}

export const trackError = (error: Error) => void Sentry.captureException(error);

/** Waits for the errors on their way, before the process ends */
export const flushErrors = () => Sentry.flush(2000);
