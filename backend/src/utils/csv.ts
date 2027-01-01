/** A spreadsheet runs a cell that starts with one of these as a formula; a quote in front makes it text */
const FORMULA = /^[=+\-@\t\r]/;

const cell = (value: string | boolean | Date | null | undefined) => {
  const text = value instanceof Date ? value.toISOString() : String(value ?? '');
  return `"${(FORMULA.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

/** The byte order mark in front tells Excel the file is UTF-8 */
export const toCsv = (header: string, rows: Parameters<typeof cell>[0][][]) =>
  `\ufeff${[header, ...rows.map((row) => row.map(cell).join(','))].join('\n')}\n`;
