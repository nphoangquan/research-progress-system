import winston from 'winston';
import Transport from 'winston-transport';
import path from 'path';
import fs from 'fs';
import { trackError } from './errorTracking';

// Create logs directory if it doesn't exist (LOG_DIR: relative to cwd, mountable in Docker)
const logsDir = path.resolve(process.env.LOG_DIR || 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}
const ERROR_LOG = path.join(logsDir, 'error.log');
const SPLAT = Symbol.for('splat'); // Where winston keeps what was logged beside the message

// JSON.stringify makes {} of an Error, so { error, userId } would lose what went wrong.
// Written the way winston writes an error that is logged on its own.
const unpackError = winston.format(({ error, ...info }) =>
  error instanceof Error
    ? { ...info, message: `${info.message} ${error.message}`, stack: error.stack }
    : { ...info, ...(error !== undefined && { error }) },
);

// Define log format
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  unpackError(),
  winston.format.json(),
);

// Define console format for development
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let msg = `${timestamp} [${level}]: ${message}`;
    if (Object.keys(meta).length > 0) {
      msg += ` ${JSON.stringify(meta)}`;
    }
    return msg;
  }),
);

/** Passes the error behind a log line on, as it was before the formats above */
class ErrorTracker extends Transport {
  override log(info: { [SPLAT]?: unknown[] }, next: () => void) {
    const meta = info[SPLAT]?.[0] as Error | { error?: unknown } | undefined;
    const error = meta instanceof Error ? meta : meta?.error;
    if (error instanceof Error) trackError(error);
    next();
  }
}

// Create logger instance
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  format: logFormat,
  defaultMeta: { service: 'research-progress-api' },
  transports: [
    // Write all logs to combined.log
    new winston.transports.File({
      filename: path.join(logsDir, 'combined.log'),
      maxsize: 5242880, // 5MB
      maxFiles: 5,
      tailable: true, // The newest lines stay in the file with this name, which the admin page reads
    }),
    // Write errors to error.log
    new winston.transports.File({
      filename: ERROR_LOG,
      level: 'error',
      maxsize: 5242880, // 5MB
      maxFiles: 5,
      tailable: true,
    }),
    // In production only errors, for `docker logs`
    new winston.transports.Console({
      format: consoleFormat,
      ...(process.env.NODE_ENV === 'production' && { level: 'error' }),
    }),
    new ErrorTracker({ level: 'error' }),
  ],
});

/** shortcut: looks in the newest 5 MB only, read the older files too if a day ever logs more */
export const countErrorsSince = async (since: Date) => {
  const log = await fs.promises.readFile(ERROR_LOG, 'utf8');
  const times = [...log.matchAll(/"timestamp":"([^"]+)"/g)];
  return times.filter(([, time]) => new Date(time!) >= since).length;
};

export default logger;
