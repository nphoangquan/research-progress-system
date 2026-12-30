import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { Empty, LoadError, LoadingRows, PageHeader, SearchField } from '../../components/ui/Page';
import Segmented from '../../components/ui/Segmented';
import { getErrorMessage } from '../../utils/errorUtils';
import HelpArticleModal, { type HelpArticle } from './HelpArticleModal';
import { askConfirm } from '../../components/ui/Confirm';

interface ListedArticle extends HelpArticle {
  creator: { id: string; fullName: string };
  updater?: { id: string; fullName: string };
}

const STATUSES = [
  { value: '', label: 'Tất cả' },
  { value: 'true', label: 'Đã xuất bản' },
  { value: 'false', label: 'Chưa xuất bản' },
];

export default function HelpManagement() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [published, setPublished] = useState('');
  const [editing, setEditing] = useState<ListedArticle | 'new' | null>(null);

  const { data: categories = [] } = useQuery<string[]>({
    queryKey: ['help-categories'],
    queryFn: async () => (await api.get('/help/categories')).data.categories,
  });

  const {
    data: allArticles,
    isError,
    refetch,
  } = useQuery<ListedArticle[]>({
    queryKey: ['admin-help-articles', search],
    queryFn: async () => (await api.get('/help', { params: search && { search } })).data.articles,
    placeholderData: keepPreviousData,
  });

  const articles = (allArticles ?? []).filter(
    (article) => !published || String(article.isPublished) === published,
  );
  const sections = [...new Set(articles.map((article) => article.category))];

  const refresh = () => {
    for (const key of ['admin-help-articles', 'help-articles', 'help-categories'])
      queryClient.invalidateQueries({ queryKey: [key] });
  };

  const togglePublish = useMutation({
    mutationFn: ({ id, isPublished }: ListedArticle) =>
      api.patch(`/help/${id}`, { isPublished: !isPublished }),
    onSuccess: (_, { isPublished }) => {
      refresh();
      toast.success(isPublished ? 'Đã ẩn bài viết' : 'Đã xuất bản bài viết');
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/help/${id}`),
    onSuccess: () => {
      refresh();
      toast.success('Bài viết đã được xóa');
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể xóa bài viết')),
  });

  return (
    <>
      <PageHeader title="Bài viết trợ giúp" subtitle="Những gì mọi người đọc ở trang Trợ giúp.">
        <button type="button" onClick={() => setEditing('new')} className="btn-primary">
          <Plus aria-hidden className="mr-2 h-4 w-4" />
          Tạo bài viết
        </button>
      </PageHeader>

      <div className="mb-8 flex flex-wrap items-center gap-3">
        <Segmented
          label="Trạng thái"
          options={STATUSES}
          value={published}
          onChange={setPublished}
        />
        <SearchField label="Tìm bài viết" value={search} onChange={setSearch} />
      </div>

      {isError && !allArticles ? (
        <LoadError what="bài viết" onRetry={refetch} />
      ) : !allArticles ? (
        <LoadingRows what="bài viết" />
      ) : articles.length === 0 ? (
        <Empty
          text={
            search || published ? 'Không có bài viết nào khớp.' : 'Chưa có bài viết trợ giúp nào.'
          }
        />
      ) : (
        <div className="space-y-9">
          {sections.map((category) => (
            <section key={category}>
              <h2 className="mb-2 text-[17px] font-semibold">{category}</h2>
              <ul className="border-t border-gray-200">
                {articles
                  .filter((article) => article.category === category)
                  .map((article) => (
                    <li
                      key={article.id}
                      className="flex flex-wrap items-start gap-x-6 gap-y-2 border-b border-gray-200 py-3"
                    >
                      <div className="min-w-0 flex-1 basis-64">
                        <h3 className="font-medium">
                          {article.title}
                          {!article.isPublished && <span className="st ml-2">Chưa xuất bản</span>}
                        </h3>
                        <p className="mt-0.5 line-clamp-2 max-w-3xl text-gray-600">
                          {article.content}
                        </p>
                        <p className="mt-1 text-sm text-gray-500">
                          {article.creator.fullName} viết
                          {article.updater &&
                            article.updater.id !== article.creator.id &&
                            `, ${article.updater.fullName} sửa lần cuối`}
                        </p>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => togglePublish.mutate(article)}
                          disabled={togglePublish.isPending}
                          aria-label={`${article.isPublished ? 'Ẩn' : 'Xuất bản'}: ${article.title}`}
                          title={article.isPublished ? 'Ẩn bài viết' : 'Xuất bản'}
                          className="iconbtn"
                        >
                          {article.isPublished ? (
                            <EyeOff aria-hidden className="h-4 w-4" />
                          ) : (
                            <Eye aria-hidden className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(article)}
                          aria-label={`Chỉnh sửa: ${article.title}`}
                          title="Chỉnh sửa"
                          className="iconbtn"
                        >
                          <Edit aria-hidden className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const isSure = await askConfirm({
                              title: `Xóa bài viết “${article.title}”?`,
                              text: 'Bài viết mất khỏi trang Trợ giúp và không khôi phục được.',
                              action: 'Xóa bài viết',
                              danger: true,
                            });
                            if (isSure) deleteMutation.mutate(article.id);
                          }}
                          disabled={deleteMutation.isPending}
                          aria-label={`Xóa: ${article.title}`}
                          title="Xóa"
                          className="iconbtn hover:text-error-700"
                        >
                          <Trash2 aria-hidden className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {editing && (
        <HelpArticleModal
          article={editing === 'new' ? undefined : editing}
          categories={categories}
          onClose={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
    </>
  );
}
