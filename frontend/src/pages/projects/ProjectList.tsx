import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTaskPanel } from '../../hooks/useTaskPanel';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import ProjectLanes from '../../components/features/ProjectTrack';
import TaskPanel from '../../components/features/TaskPanel';
import { TrackLegend } from '../../components/features/TrackCards';
import DateRangePicker from '../../components/ui/DateRangePicker';
import {
  Empty,
  FilterToggle,
  LoadError,
  LoadingRows,
  PageHeader,
  SearchField,
} from '../../components/ui/Page';
import Pagination, { ListTop } from '../../components/ui/Pagination';
import Segmented from '../../components/ui/Segmented';
import SelectDropdown from '../../components/ui/SelectDropdown';
import PeoplePicker from '../../components/ui/PeoplePicker';
import api from '../../lib/axios';
import type { TrackProject } from '../../types/track';
import { translateProjectStatus } from '../analytics/utils';

const PAGE_SIZE = 12;
const STATUSES = [
  { value: '', label: 'Tất cả' },
  ...['IN_PROGRESS', 'NOT_STARTED', 'UNDER_REVIEW', 'COMPLETED', 'CANCELLED', 'ARCHIVED'].map(
    (value) => ({ value, label: translateProjectStatus(value) }),
  ),
];

// The keys are the names of the API's parameters
const NO_FILTERS = {
  status: '',
  search: '',
  progress: '',
  lecturer: [] as string[],
  startDate: '',
  endDate: '',
  includeArchived: '',
};

export default function ProjectList() {
  const { getCurrentUser } = useAuth();
  const user = getCurrentUser();
  const { taskId, openTask, closeTask } = useTaskPanel();
  const { filters, query, page, changeFilters, clearFilters, setPage } = useUrlFilters(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const { data, isError, refetch, isPlaceholderData } = useQuery<{
    projects: TrackProject[];
    pagination: { page: number; limit: number; total: number; pages: number };
  }>({
    queryKey: ['projects', query, page],
    queryFn: async () => {
      const params = new URLSearchParams(query);
      params.set('withTasks', 'true');
      params.set('page', String(page));
      params.set('limit', String(PAGE_SIZE));
      return (await api.get(`/projects?${params}`)).data;
    },
    placeholderData: keepPreviousData,
  });

  if (!user) return null;

  const isStudent = user.role === 'STUDENT';
  const moreFilters = [
    filters.progress,
    filters.lecturer.length,
    filters.startDate || filters.endDate,
    filters.includeArchived,
  ].filter(Boolean).length;
  const isFiltered = moreFilters > 0 || filters.status !== '' || filters.search !== '';

  return (
    <>
      <PageHeader title="Dự án" subtitle="Mỗi hàng là một dự án, mỗi mốc là hạn của một nhiệm vụ.">
        <Link to="/projects/archived" className="btn-secondary">
          Dự án đã lưu trữ
        </Link>
        {!isStudent && (
          <Link to="/projects/new" className="btn-primary">
            <Plus aria-hidden className="mr-2 h-4 w-4" />
            Tạo dự án
          </Link>
        )}
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented
          label="Trạng thái dự án"
          options={STATUSES}
          value={filters.status}
          onChange={(status) => changeFilters({ status })}
        />
        <SearchField
          label="Tìm dự án"
          value={filters.search}
          onChange={(search) => changeFilters({ search })}
        />
        <FilterToggle
          isOpen={showFilters}
          count={moreFilters}
          controls="project-filters"
          onToggle={() => setShowFilters(!showFilters)}
          onClear={() =>
            changeFilters({ ...NO_FILTERS, status: filters.status, search: filters.search })
          }
        />
      </div>

      {showFilters && (
        <div id="project-filters" className="mb-6 border-y border-gray-200 py-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {!isStudent && (
              <PeoplePicker
                selectedUsers={filters.lecturer}
                onSelectionChange={(lecturer) => changeFilters({ lecturer })}
                placeholder="Tất cả giảng viên"
                role="LECTURER"
                label="Giảng viên"
              />
            )}
            <DateRangePicker
              value={
                filters.startDate || filters.endDate
                  ? { startDate: filters.startDate || null, endDate: filters.endDate || null }
                  : null
              }
              onChange={(range) =>
                changeFilters({ startDate: range?.startDate ?? '', endDate: range?.endDate ?? '' })
              }
              label="Ngày tạo dự án"
            />
            <SelectDropdown
              label="Tiến độ"
              options={[
                { id: '', fullName: 'Tất cả tiến độ' },
                { id: '0-25', fullName: '0-25%' },
                { id: '25-50', fullName: '25-50%' },
                { id: '50-75', fullName: '50-75%' },
                { id: '75-100', fullName: '75-100%' },
              ]}
              value={filters.progress}
              onChange={(progress) => changeFilters({ progress })}
              placeholder="Tất cả tiến độ"
            />
          </div>
          <label className="mt-4 flex w-fit items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={filters.includeArchived !== ''}
              onChange={(event) =>
                changeFilters({ includeArchived: event.target.checked ? 'true' : '' })
              }
              className="h-4 w-4 accent-gray-900"
            />
            Hiện cả dự án đã lưu trữ
          </label>
        </div>
      )}

      {isError && !data ? (
        <LoadError what="dự án" onRetry={refetch} />
      ) : !data ? (
        <LoadingRows what="dự án" tall />
      ) : data.projects.length === 0 ? (
        <Empty
          text={
            isFiltered
              ? 'Không có dự án nào khớp với bộ lọc.'
              : isStudent
                ? 'Bạn chưa ở trong dự án nào. Giảng viên sẽ thêm bạn vào dự án.'
                : 'Chưa có dự án nào. Tạo dự án đầu tiên để bắt đầu giao việc.'
          }
        >
          {isFiltered && (
            <button type="button" onClick={clearFilters} className="btn-secondary">
              Xóa bộ lọc
            </button>
          )}
        </Empty>
      ) : (
        <div aria-busy={isPlaceholderData}>
          <ListTop
            what="dự án"
            currentPage={data.pagination.page}
            totalPages={data.pagination.pages}
            totalCount={data.pagination.total}
            onPageChange={setPage}
          />
          <TrackLegend />
          <ProjectLanes projects={data.projects} onOpenTask={openTask} />
          <div className="mt-6">
            <Pagination
              currentPage={data.pagination.page}
              totalPages={data.pagination.pages}
              totalCount={data.pagination.total}
              limit={data.pagination.limit}
              onPageChange={setPage}
            />
          </div>
        </div>
      )}

      <TaskPanel taskId={taskId} onClose={closeTask} />
    </>
  );
}
