import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import Legend from '../components/features/Legend';
import { Empty, LoadError, LoadingRows, PageHeader, SearchField } from '../components/ui/Page';
import Segmented from '../components/ui/Segmented';
import api from '../lib/axios';
import { formatDay } from '../utils/taskUtils';

interface HelpArticle {
  id: string;
  title: string;
  content: string;
  category: string;
  updatedAt: string;
}

export default function Help() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');

  const { data: categories = [] } = useQuery<string[]>({
    queryKey: ['help-categories'],
    queryFn: async () => (await api.get('/help/categories')).data.categories,
  });
  const {
    data: articles,
    isError,
    refetch,
  } = useQuery<HelpArticle[]>({
    queryKey: ['help-articles', search, category],
    queryFn: async () =>
      (
        await api.get('/help', {
          params: { ...(search && { search }), ...(category && { category }) },
        })
      ).data.articles,
    placeholderData: keepPreviousData,
  });
  const sections = [...new Set(articles?.map((article) => article.category))];

  return (
    <>
      <PageHeader title="Trợ giúp" subtitle="Bấm vào một câu để đọc hướng dẫn." />

      <section className="mb-10 max-w-3xl">
        <h2 className="mb-3 text-[17px] font-semibold">Ký hiệu trên trục tiến độ</h2>
        <Legend />
      </section>

      <div className="mb-8 flex flex-wrap items-center gap-3">
        {categories.length > 1 && (
          <Segmented
            label="Danh mục"
            options={[
              { value: '', label: 'Tất cả' },
              ...categories.map((name) => ({ value: name, label: name })),
            ]}
            value={category}
            onChange={setCategory}
          />
        )}
        <SearchField label="Tìm hướng dẫn" value={search} onChange={setSearch} />
      </div>

      {isError && !articles ? (
        <LoadError what="bài trợ giúp" onRetry={refetch} />
      ) : !articles ? (
        <LoadingRows what="bài trợ giúp" />
      ) : articles.length === 0 ? (
        <Empty text={search || category ? 'Không có bài nào khớp.' : 'Chưa có bài trợ giúp nào.'} />
      ) : (
        <div className="max-w-3xl space-y-9">
          {sections.map((name) => (
            <section key={name}>
              <h2 className="mb-2 text-[17px] font-semibold">{name}</h2>
              <div className="border-t border-gray-200">
                {articles
                  .filter((article) => article.category === name)
                  .map((article) => (
                    <details key={article.id} className="fold">
                      <summary>
                        {article.title}
                        <ChevronDown aria-hidden />
                      </summary>
                      <div className="whitespace-pre-wrap break-words pb-2 leading-relaxed text-gray-700">
                        {article.content}
                      </div>
                      <p className="pb-4 text-sm text-gray-500">
                        Cập nhật {formatDay(new Date(article.updatedAt))}
                      </p>
                    </details>
                  ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
