import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useDebounce } from 'use-debounce';
import api from '../lib/axios';
import {
  documentStatusLabels,
  translatePriority,
  translateProjectStatus,
} from '../pages/analytics/utils';
import { formatDay, translateTaskStatus } from '../utils/taskUtils';
import Segmented from './ui/Segmented';
import { CheckSquare, Clock, FileText, FolderOpen, Search, TrendingUp, X } from 'lucide-react';

interface SearchResult {
  id: string;
  type: 'project' | 'task' | 'document';
  title: string;
  /** Đoạn văn khớp nhất, trong mô tả hoặc trong nội dung tệp */
  snippet: string;
  inContent: boolean;
  /** Các từ khớp, không dấu */
  matches: string[];
  projectTitle?: string;
  status?: string;
  priority?: string;
  updatedAt: string;
}

interface SearchSuggestion {
  id: string;
  text: string;
  type: 'recent' | 'popular' | 'suggestion';
}

const translateStatus = {
  project: translateProjectStatus,
  task: translateTaskStatus,
  document: (status: string) => documentStatusLabels[status as 'PENDING'] ?? status,
};

const TYPES = {
  project: { label: 'Dự án', path: '/projects', icon: FolderOpen },
  task: { label: 'Nhiệm vụ', path: '/tasks', icon: CheckSquare },
  document: { label: 'Tài liệu', path: '/documents', icon: FileText },
};

const SUGGESTION_ICONS = { recent: Clock, popular: TrendingUp, suggestion: Search };

const OPTION_ID = 'global-search-option-';

const removeAccents = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');

/** Marks the matched words, whatever their accents. */
function Highlight({ text, words }: { text: string; words: string[] }) {
  return text
    .normalize('NFC')
    .split(/([\p{L}\p{N}]+)/u)
    .map((part, i) =>
      words.includes(removeAccents(part)) ? (
        <mark key={i} className="rounded-sm bg-gray-300 text-gray-900">
          {part}
        </mark>
      ) : (
        part
      ),
    );
}

export default function GlobalSearch() {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [type, setType] = useState<SearchResult['type'] | ''>('');
  const showSuggestions = !query.trim();

  // Debounce query để tránh spam API calls
  const [debouncedQuery] = useDebounce(query, 400);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  // Search results query
  const {
    data: searchResults,
    isLoading: isSearching,
    isError: searchFailed,
    isPlaceholderData,
  } = useQuery<SearchResult[]>({
    queryKey: ['globalSearch', debouncedQuery, type],
    queryFn: async () => {
      const response = await api.get('/search', {
        params: { q: debouncedQuery.trim(), types: type || Object.keys(TYPES).join(',') },
      });
      return response.data.results;
    },
    enabled: !!debouncedQuery.trim() && isOpen,
    staleTime: 30000,
    // Keep the list on screen while the next one loads
    placeholderData: keepPreviousData,
  });

  // Search suggestions query
  const { data: suggestions } = useQuery<SearchSuggestion[]>({
    queryKey: ['searchSuggestions'],
    queryFn: async () => {
      try {
        const response = await api.get('/search/suggestions');
        const serverSuggestions = response.data.suggestions || [];
        const historySuggestions = getSearchHistory();
        const recent = new Set(historySuggestions.map(({ text }) => text));
        return [
          ...historySuggestions,
          ...serverSuggestions.filter(({ text }: SearchSuggestion) => !recent.has(text)),
        ];
      } catch (error) {
        console.error('Search suggestions API error:', error);
        return getSearchHistory();
      }
    },
    enabled: isOpen && !debouncedQuery.trim(),
  });

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl/Cmd + K to open search
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        if (document.querySelector('[aria-modal="true"]')) return; // a dialog is open
        setIsOpen(true);
        searchInputRef.current?.select(); // already open
      }

      // Escape to close search
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        setQuery('');
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Handle click outside to close
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        // Không reset query để user có thể tiếp tục search
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  const saveSearchHistory = useCallback((searchQuery: string) => {
    try {
      const existingHistory = JSON.parse(localStorage.getItem('recentSearches') || '[]');
      const newHistory = [
        searchQuery,
        ...existingHistory.filter((item: string) => item !== searchQuery),
      ].slice(0, 10);
      localStorage.setItem('recentSearches', JSON.stringify(newHistory));
    } catch (error) {
      console.error('Error saving search history:', error);
    }
  }, []);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setQuery(value);
    // The best result is ready for Enter; a suggestion has to be picked
    setSelectedIndex(value.trim() ? 0 : -1);
  }, []);

  const handleItemClick = useCallback(
    (item: SearchResult | SearchSuggestion) => {
      if ('text' in item) {
        // Suggestion: search for it, keep the dialog open
        setQuery(item.text);
        setSelectedIndex(0);
        saveSearchHistory(item.text);
        searchInputRef.current?.focus();
        return;
      }
      saveSearchHistory(query.trim());
      navigate(`${TYPES[item.type].path}/${item.id}`);
      setIsOpen(false);
    },
    [navigate, saveSearchHistory, query],
  );

  const items: (SearchResult | SearchSuggestion)[] =
    (showSuggestions ? suggestions : searchResults) ?? [];
  // Typed text the results on screen do not answer yet
  const isStale = !showSuggestions && (query !== debouncedQuery || isPlaceholderData);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = selectedIndex + (e.key === 'ArrowDown' ? 1 : -1);
      if (next < 0 || next >= items.length) return;
      setSelectedIndex(next);
      document.getElementById(OPTION_ID + next)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!isStale && items[selectedIndex]) handleItemClick(items[selectedIndex]);
    }
  };

  const getSearchHistory = (): SearchSuggestion[] => {
    try {
      const history = JSON.parse(localStorage.getItem('recentSearches') || '[]');
      return history.map((query: string, index: number) => ({
        id: `recent-${index}`,
        text: query,
        type: 'recent' as const,
      }));
    } catch (error) {
      console.error('Error getting search history:', error);
      return [];
    }
  };

  const clearSearch = useCallback(() => {
    setQuery('');
    setSelectedIndex(-1);
    searchInputRef.current?.focus();
  }, []);

  return (
    <>
      {/* Search Trigger Button */}
      <button
        onClick={() => setIsOpen(true)}
        aria-label="Tìm kiếm"
        aria-keyshortcuts="Control+K"
        className="find"
      >
        <Search aria-hidden className="h-4 w-4 shrink-0" />
        <span>Tìm kiếm</span>
        <kbd>Ctrl K</kbd>
      </button>

      {/* Rendered in body, above the header */}
      {isOpen &&
        createPortal(
          <div className="pointer-events-none fixed inset-0 z-[9999] flex items-start justify-center p-4 sm:pt-[12vh]">
            <div
              ref={searchRef}
              role="dialog"
              aria-label="Tìm kiếm"
              className="search raised pointer-events-auto"
            >
              <div className="flex items-center gap-3 px-5 pt-4">
                <Search aria-hidden className="h-5 w-5 shrink-0 text-gray-500" />
                <input
                  ref={searchInputRef}
                  type="text"
                  maxLength={200}
                  role="combobox"
                  aria-label="Tìm dự án, nhiệm vụ, tài liệu"
                  aria-expanded={items.length > 0}
                  aria-controls="global-search-list"
                  aria-activedescendant={
                    items[selectedIndex] ? OPTION_ID + selectedIndex : undefined
                  }
                  placeholder="Tìm dự án, nhiệm vụ, tài liệu"
                  className="min-w-0 flex-1 bg-white py-1 text-lg outline-none"
                  value={query}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  autoFocus
                  onFocus={(e) => e.target.select()} // typing replaces the last search
                />
                {query && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    aria-label="Xóa nội dung tìm kiếm"
                    className="iconbtn -mr-2"
                  >
                    <X aria-hidden className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="border-b border-gray-200 px-5 py-3">
                <Segmented
                  label="Tìm trong"
                  options={[
                    { value: '', label: 'Tất cả' },
                    ...Object.entries(TYPES).map(([value, { label }]) => ({
                      value: value as SearchResult['type'],
                      label,
                    })),
                  ]}
                  value={type}
                  onChange={(next) => {
                    setType(next);
                    setSelectedIndex(query.trim() ? 0 : -1);
                    searchInputRef.current?.focus();
                  }}
                />
              </div>

              <div
                id="global-search-list"
                role="listbox"
                aria-label={showSuggestions ? 'Gợi ý' : 'Kết quả'}
                aria-busy={isStale || isSearching}
                className="max-h-[min(26rem,55vh)] overflow-y-auto p-2"
              >
                {showSuggestions
                  ? suggestions?.map((suggestion, index) => {
                      const Icon = SUGGESTION_ICONS[suggestion.type];
                      return (
                        <button
                          key={suggestion.id}
                          type="button"
                          id={OPTION_ID + index}
                          role="option"
                          aria-selected={selectedIndex === index}
                          onClick={() => handleItemClick(suggestion)}
                          className="search-item"
                        >
                          <Icon aria-hidden className="mt-[3px] h-4 w-4 shrink-0 text-gray-500" />
                          <span className="min-w-0 break-words">{suggestion.text}</span>
                        </button>
                      );
                    })
                  : searchResults?.map((result, index) => {
                      const { icon: Icon, label } = TYPES[result.type];
                      return (
                        <button
                          key={`${result.type}-${result.id}`}
                          type="button"
                          id={OPTION_ID + index}
                          role="option"
                          aria-selected={selectedIndex === index}
                          onClick={() => handleItemClick(result)}
                          className="search-item"
                        >
                          <Icon aria-hidden className="mt-[3px] h-4 w-4 shrink-0 text-gray-600" />
                          <span className="min-w-0 flex-1">
                            <span className="block break-words font-medium">
                              <Highlight text={result.title} words={result.matches} />
                            </span>
                            {result.snippet && (
                              <span className="mt-0.5 line-clamp-2 break-words text-sm text-gray-600">
                                {result.inContent && 'Trong tệp: '}
                                <Highlight text={result.snippet} words={result.matches} />
                              </span>
                            )}
                            <span className="mt-0.5 block text-[13px] text-gray-600">
                              {[
                                label,
                                result.status && translateStatus[result.type](result.status),
                                result.priority &&
                                  `ưu tiên ${translatePriority(result.priority).toLowerCase()}`,
                                result.projectTitle,
                                `cập nhật ${formatDay(new Date(result.updatedAt))}`,
                              ]
                                .filter(Boolean)
                                .join(', ')}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                {!showSuggestions && (
                  <p role="status" className="px-3 text-gray-600">
                    {isSearching ? (
                      <span className="block py-5">Đang tìm...</span>
                    ) : searchFailed ? (
                      <span className="block py-5">
                        Không tìm được. Kiểm tra kết nối rồi thử lại.
                      </span>
                    ) : searchResults?.length === 0 ? (
                      <span className="block py-5">
                        Không có gì khớp với “{debouncedQuery}”. Thử ít từ hơn hoặc tìm trong Tất
                        cả.
                      </span>
                    ) : null}
                  </p>
                )}
              </div>

              <p className="border-t border-gray-200 px-5 py-2.5 text-[13px] text-gray-600 max-sm:hidden">
                Phím lên xuống để chọn, Enter để mở, Esc để đóng
              </p>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
