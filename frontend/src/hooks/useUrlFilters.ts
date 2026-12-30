import { useSearchParams } from 'react-router-dom';

type Filters = Record<string, string | string[]>;

/**
 * Filters and the page number of a list, kept in the address: going back from a task, a reload
 * and a sent link all show the same rows. `empty` names the filters, an array for several values
 */
export function useUrlFilters<T extends Filters>(empty: T) {
  const [params, setParams] = useSearchParams();

  const filters = Object.fromEntries(
    Object.entries(empty).map(([key, value]) => [
      key,
      Array.isArray(value) ? params.getAll(key) : (params.get(key) ?? ''),
    ]),
  ) as T;

  /** A new filter starts from the first page again */
  const change = (changes: Partial<T>, page = 1) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const key of Object.keys(empty).filter((name) => name in changes)) {
          next.delete(key);
          for (const item of [changes[key]!].flat()) if (item) next.append(key, item);
        }
        next.delete('page');
        if (page > 1) next.set('page', String(page));
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  // The names are the API's own, so the address is also the request
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    for (const item of [value].flat()) if (item) query.append(key, item);
  }

  return {
    filters,
    query: query.toString(),
    page: Math.max(1, Number(params.get('page')) || 1),
    changeFilters: (changes: Partial<T>) => change(changes),
    clearFilters: () => change(empty),
    setPage: (page: number) => change({}, page),
  };
}
