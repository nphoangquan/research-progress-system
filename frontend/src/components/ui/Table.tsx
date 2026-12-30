import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';

export interface Column<T> {
  label: string;
  cell: (row: T) => ReactNode;
  sortKey?: string;
}

interface TableProps<T> {
  label: string;
  columns: Column<T>[];
  rows: T[];
  sort?: { by: string; order: 'asc' | 'desc' };
  onSort?: (key: string) => void;
}

/** On a phone each row becomes a block with its headings inside, so nothing hides off the screen */
export default function Table<T extends object>({
  label,
  columns,
  rows,
  sort,
  onSort,
}: TableProps<T>) {
  return (
    <table className="table" aria-label={label}>
      <thead>
        <tr>
          {columns.map((column) => {
            const isSorted = !!column.sortKey && sort?.by === column.sortKey;
            const Arrow = sort?.order === 'asc' ? ArrowUp : ArrowDown;
            return (
              <th
                key={column.label}
                scope="col"
                aria-sort={
                  isSorted ? (sort?.order === 'asc' ? 'ascending' : 'descending') : undefined
                }
              >
                {column.sortKey ? (
                  <button
                    type="button"
                    onClick={() => onSort?.(column.sortKey!)}
                    className={`hv inline-flex items-center gap-1 ${isSorted ? 'text-gray-900' : ''}`}
                  >
                    {column.label}
                    {isSorted && <Arrow aria-hidden className="h-3.5 w-3.5" />}
                  </button>
                ) : (
                  column.label
                )}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={'id' in row ? String(row.id) : index} role="row">
            {columns.map((column) => (
              <td key={column.label} role="cell" data-label={column.label}>
                <div className="min-w-0">{column.cell(row)}</div>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
