import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useAuth } from '../../hooks/useAuth';
import FilePicker from '../../components/ui/FilePicker';
import { PageHeader } from '../../components/ui/Page';
import ProjectPicker from '../../components/ui/ProjectPicker';
import SelectDropdown from '../../components/ui/SelectDropdown';
import api from '../../lib/axios';
import { getErrorMessage } from '../../utils/errorUtils';

const CATEGORIES = [
  { id: 'PROJECT', fullName: 'Tài liệu của dự án', hint: 'Chỉ người trong dự án xem được.' },
  { id: 'REFERENCE', fullName: 'Tài liệu tham khảo', hint: 'Đăng vào thư viện công khai.' },
  { id: 'TEMPLATE', fullName: 'Biểu mẫu', hint: 'Đăng vào thư viện công khai.' },
  { id: 'GUIDELINE', fullName: 'Hướng dẫn', hint: 'Đăng vào thư viện công khai.' },
  { id: 'SYSTEM', fullName: 'Tài liệu hệ thống', hint: 'Đăng vào thư viện công khai.' },
];

export default function DocumentUpload() {
  const { projectId } = useParams<{ projectId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuth().getCurrentUser();

  const [files, setFiles] = useState<File[]>([]);
  const [description, setDescription] = useState('');
  const [projectIds, setProjectIds] = useState<string[]>(projectId ? [projectId] : []);
  const [category, setCategory] = useState('PROJECT');
  const [accessLevel, setAccessLevel] = useState('STUDENT');
  const [isUploading, setIsUploading] = useState(false);

  const isForProject = category === 'PROJECT';
  const listPath = projectId ? `/projects/${projectId}/documents` : '/documents';

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}`)).data.project,
    enabled: !!projectId,
  });

  const upload = async (targetId?: string) => {
    const formData = new FormData();
    formData.append('file', files[0]);
    if (targetId) formData.append('projectId', targetId);
    if (description.trim()) formData.append('description', description.trim());
    formData.append('category', category);
    formData.append('accessLevel', accessLevel);
    await api.post('/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (files.length === 0) return toast.error('Hãy chọn một tệp');
    if (isForProject && projectIds.length === 0) return toast.error('Hãy chọn ít nhất một dự án');

    const targets = isForProject ? projectIds : [undefined];
    let done = 0;
    let lastError: unknown;
    setIsUploading(true);
    for (const target of targets) {
      try {
        await upload(target);
        done++;
      } catch (error) {
        lastError = error;
      }
    }
    setIsUploading(false);

    if (done < targets.length) {
      const reason = getErrorMessage(lastError, 'Tải lên thất bại');
      toast.error(
        targets.length > 1
          ? `${targets.length - done} dự án chưa nhận được tệp: ${reason}`
          : reason,
      );
    }
    if (done === 0) return;
    toast.success(done > 1 ? `Đã tải tệp lên ${done} dự án` : 'Tải lên tài liệu thành công!');
    for (const key of ['project', 'documents', 'document-stats']) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
    navigate(
      !isForProject
        ? '/library'
        : projectIds.length === 1
          ? `/projects/${projectIds[0]}/documents`
          : '/documents',
    );
  };

  if (!user) return null;

  return (
    <>
      <PageHeader
        back={{ to: listPath, label: projectId ? 'Tài liệu dự án' : 'Tất cả tài liệu' }}
        title="Tải lên tài liệu"
        subtitle={projectId ? project?.title : 'Tệp được đọc nội dung để tìm kiếm sau vài phút.'}
      />

      <form onSubmit={handleSubmit} className="form">
        <FilePicker files={files} onChange={setFiles} />

        {user.role === 'ADMIN' && !projectId && (
          <div>
            <SelectDropdown
              label="Danh mục"
              options={CATEGORIES}
              value={category}
              onChange={setCategory}
            />
            <p className="mt-1.5 text-sm text-gray-500">
              {CATEGORIES.find(({ id }) => id === category)!.hint}
            </p>
          </div>
        )}

        {!projectId && isForProject && (
          <ProjectPicker
            label="Dự án"
            required
            selectedProjects={projectIds}
            onSelectionChange={setProjectIds}
            placeholder="Chọn dự án"
          />
        )}

        {['REFERENCE', 'TEMPLATE', 'GUIDELINE'].includes(category) && (
          <SelectDropdown
            label="Ai xem được"
            options={[
              { id: 'STUDENT', fullName: 'Mọi người' },
              { id: 'LECTURER', fullName: 'Chỉ giảng viên' },
            ]}
            value={accessLevel}
            onChange={setAccessLevel}
          />
        )}

        <div>
          <label htmlFor="description" className="mb-2 block text-sm font-medium text-gray-700">
            Mô tả (không bắt buộc)
          </label>
          <textarea
            id="description"
            rows={4}
            className="input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>

        <div className="form-actions">
          <button
            type="submit"
            disabled={files.length === 0 || isUploading}
            className="btn-primary"
          >
            {isUploading ? 'Đang tải lên...' : 'Tải lên tài liệu'}
          </button>
          <Link to={listPath} className="btn-secondary">
            Hủy
          </Link>
        </div>
      </form>
    </>
  );
}
