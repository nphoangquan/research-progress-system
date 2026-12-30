import { fork } from 'child_process';

/** Enough for a normal 25 MB file. A damaged PDF can ask for many times its own size. */
const MAX_HEAP_MB = 384;
/** Normal files take a few seconds; one that nearly fills the memory can drag on for minutes. */
const TIMEOUT_MS = 30_000;

let previous: Promise<unknown> = Promise.resolve();

/**
 * extractText() in a process of its own: a file that uses up the memory or never ends stops
 * that process, not the server. One file at a time, so many uploads cannot add up.
 */
export function readFileText(path: string, mimeType: string): Promise<string | null> {
  const result = previous.then(() => run(path, mimeType));
  previous = result.catch(() => undefined);
  return result;
}

function run(path: string, mimeType: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const child = fork(require.resolve('./extractText'), ['--child', path, mimeType], {
      execArgv: [`--max-old-space-size=${MAX_HEAP_MB}`],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      timeout: TIMEOUT_MS,
      killSignal: 'SIGKILL',
    });
    child.once('message', ({ text, error }: { text: string | null; error?: string }) =>
      error ? reject(new Error(error)) : resolve(text),
    );
    child.once('error', reject);
    // Comes after any message, so this only counts when the process ended without an answer
    child.once('disconnect', () => reject(new Error('Tệp bị hỏng hoặc quá phức tạp để đọc')));
  });
}
