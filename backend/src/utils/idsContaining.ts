import { prisma } from './prisma';

/**
 * Projects, tasks or documents whose name or description contains the text, whatever the accents:
 * "giao dien" finds "Giao diện". Prisma's `contains` only forgives letter case.
 */
// shortcut: scans every entry and passes ids to Prisma (32,767 at most), join in SQL when a table gets near that
export const idsContaining = async (
  type: 'project' | 'task' | 'document',
  text: string,
): Promise<string[]> => {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT entity_id AS id FROM search_entries
    WHERE type = ${type} AND position = 0
      AND strpos(
        lower(unaccent(normalize(title || E'\n' || body, NFC))),
        lower(unaccent(${text.normalize('NFC')}))
      ) > 0`;
  return rows.map(({ id }) => id);
};
