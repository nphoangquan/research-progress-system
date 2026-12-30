import { readFile } from 'fs/promises';
import { strFromU8, unzipSync } from 'fflate';

const MAX_CHARACTERS = 1_000_000;
const MAX_UNZIPPED_BYTES = 50 * 1024 * 1024;
const MAX_PDF_PAGES = 1000;

/** XML parts holding the text of each Office format, all of them zip files. */
const OFFICE_PARTS: Record<string, RegExp> = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    /^word\/(document|footnotes|endnotes)\.xml$/,
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    /^ppt\/(slides|notesSlides)\/[^/]+\.xml$/,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    /^xl\/(sharedStrings|worksheets\/[^/]+)\.xml$/,
};

/** Text of a file, or null when this type cannot be read. Throws on a damaged file. */
export async function extractText(file: Buffer, mimeType: string): Promise<string | null> {
  let text: string;
  if (mimeType === 'application/pdf') text = await readPdf(file);
  else if (mimeType === 'text/plain') text = readPlain(file);
  else if (OFFICE_PARTS[mimeType]) text = readOffice(file, OFFICE_PARTS[mimeType]);
  else return null;

  return (
    text
      .normalize('NFC')
      // PostgreSQL text cannot hold NUL
      .replaceAll('\0', '')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ ?\n ?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, MAX_CHARACTERS)
  );
}

async function readPdf(file: Buffer): Promise<string> {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(file));
  try {
    let text = '';
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PDF_PAGES); n++) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      for (const item of items) {
        if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '');
      }
      text += '\n\n';
      page.cleanup();
      if (text.length > MAX_CHARACTERS) break;
      // Let other requests run between pages
      await new Promise((resolve) => setImmediate(resolve));
    }
    return text;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

function readPlain(file: Buffer): string {
  // Notepad's "Unicode" files
  if (file[0] === 0xff && file[1] === 0xfe) return file.toString('utf16le').slice(1);
  return file.toString('utf8').replace(/^\uFEFF/, '');
}

function readOffice(file: Buffer, wanted: RegExp): string {
  let total = 0;
  const parts = unzipSync(new Uint8Array(file), {
    filter: ({ name, originalSize }) => {
      if (!wanted.test(name)) return false;
      total += originalSize;
      if (total > MAX_UNZIPPED_BYTES) throw new Error('Tệp giải nén quá lớn');
      return true;
    },
  });
  if (Object.keys(parts).length === 0) throw new Error('Tệp không đúng định dạng');
  return Object.keys(parts)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((name) =>
      strFromU8(parts[name])
        // Cell numbers, field codes and tracked deletions are not text
        .replace(/<(v|w:instrText|w:delText)[ >][^<]*<\/\1>/g, '')
        .replace(/<w:tab\/>|<w:br[^>]*\/>|<a:br[^>]*\/>|<\/w:tc>/g, ' ')
        .replace(/<\/(w:p|a:p|si|row)>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, code) => {
          const point = parseInt(code, hex ? 16 : 10);
          return point <= 0x10ffff ? String.fromCodePoint(point) : '';
        })
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&'),
    )
    .join('\n');
}

/** Splits text into overlapping parts, at line ends, sentence ends or spaces when it can. */
export function splitText(text: string, size = 1200, overlap = 150): string[] {
  const parts: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + size, text.length);
    if (end < text.length) {
      const floor = start + size / 2;
      const breaks = ['\n', '. ', ' '].map((mark) => text.lastIndexOf(mark, end) + mark.length);
      end = breaks.find((at) => at > floor && at <= end) ?? end;
    }
    const part = text.slice(start, end).trim();
    if (part) parts.push(part);
    if (end >= text.length) break;
    const next = text.indexOf(' ', end - overlap) + 1;
    start = next > 0 && next < end ? next : end;
  }
  return parts;
}

// Started by readFileText.ts
if (process.argv[2] === '--child') {
  const [path, mimeType] = process.argv.slice(3);
  readFile(path)
    .then((file) => extractText(file, mimeType))
    .then(
      (text) => ({ text }),
      (error) => ({ error: error instanceof Error ? error.message : String(error) }),
    )
    .then((answer) => process.send!(answer, () => process.exit()));
}
