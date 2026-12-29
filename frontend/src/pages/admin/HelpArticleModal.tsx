import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { getErrorMessage } from '../../utils/errorUtils';
import CategoryInput from '../../components/ui/CategoryInput';
import { Check, Field } from '../../components/ui/Field';
import Modal from '../../components/ui/Modal';

export interface HelpArticle {
  id: string;
  title: string;
  content: string;
  category: string;
  order: number;
  isPublished: boolean;
}

interface HelpArticleModalProps {
  article?: HelpArticle; // Without one it creates an article
  categories: string[];
  onClose: () => void;
}

export default function HelpArticleModal({ article, categories, onClose }: HelpArticleModalProps) {
  const [formData, setFormData] = useState({
    title: article?.title ?? '',
    content: article?.content ?? '',
    category: article?.category ?? '',
    order: article?.order ?? 0,
    isPublished: article?.isPublished ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const saveMutation = useMutation({
    mutationFn: () =>
      article ? api.patch(`/help/${article.id}`, formData) : api.post('/help', formData),
    onSuccess: () => {
      toast.success(article ? 'Bài viết đã được cập nhật' : 'Bài viết đã được tạo thành công');
      onClose();
    },
    onError: (error: any) => {
      setErrors({ general: getErrorMessage(error, 'Không thể lưu bài viết') });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    const newErrors: Record<string, string> = {};
    if (!formData.title.trim()) newErrors.title = 'Tiêu đề là bắt buộc';
    if (!formData.content.trim()) newErrors.content = 'Nội dung là bắt buộc';
    if (!formData.category) newErrors.category = 'Danh mục là bắt buộc';

    setErrors(newErrors);
    if (Object.keys(newErrors).length === 0) saveMutation.mutate();
  };

  const title = article ? 'Chỉnh sửa bài viết' : 'Tạo bài viết trợ giúp';

  return (
    <Modal title={title} size="lg" busy={saveMutation.isPending} onClose={onClose}>
      <form onSubmit={handleSubmit} className="contents">
        <div className="modal-body space-y-4">
          <Field
            label="Tiêu đề"
            required
            error={errors.title}
            hint={`${formData.title.length}/200 ký tự`}
          >
            <input
              type="text"
              autoFocus
              maxLength={200}
              className={errors.title ? 'input-error' : 'input'}
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            />
          </Field>

          <Field label="Nội dung" required error={errors.content}>
            <textarea
              rows={8}
              className={errors.content ? 'input-error' : 'input'}
              value={formData.content}
              onChange={(e) => setFormData({ ...formData, content: e.target.value })}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <CategoryInput
              value={formData.category}
              onChange={(category) => setFormData({ ...formData, category })}
              categories={categories}
              error={errors.category}
            />
            <Field label="Thứ tự hiển thị" hint="Số nhỏ đứng trước">
              <input
                type="number"
                min="0"
                className="input"
                value={formData.order}
                onChange={(e) =>
                  setFormData({ ...formData, order: parseInt(e.target.value, 10) || 0 })
                }
              />
            </Field>
          </div>

          <Check
            checked={formData.isPublished}
            onChange={(isPublished) => setFormData({ ...formData, isPublished })}
          >
            Xuất bản, để mọi người đọc được
          </Check>

          {errors.general && (
            <p role="alert" className="text-error-700">
              {errors.general}
            </p>
          )}
        </div>
        <div className="modal-foot">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
            disabled={saveMutation.isPending}
          >
            Hủy
          </button>
          <button type="submit" className="btn-primary" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? 'Đang lưu...' : article ? 'Lưu thay đổi' : 'Tạo bài viết'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
