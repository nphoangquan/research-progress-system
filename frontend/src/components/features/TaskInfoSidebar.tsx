import SelectDropdown from '../ui/SelectDropdown';
import DatePicker from '../ui/DatePicker';
import Chip from '../ui/Chip';
import Avatar from '../ui/Avatar';
import { useHoverCard } from '../ui/HoverCard';
import { PersonCard } from './TrackCards';
import type { TaskData } from '../../types/task';
import {
  TASK_STATUSES,
  formatDateTime,
  formatDay,
  getDue,
  getDueDateEnd,
} from '../../utils/taskUtils';
import { STATE_LABELS, getTaskState } from '../../utils/track';
import { translatePriority } from '../../pages/analytics/utils';

interface EditData {
  status: string;
  priority: string;
  assigneeId: string;
  dueDate: string;
}

interface TaskInfoSidebarProps {
  task: TaskData;
  isEditing: boolean;
  editData: EditData;
  onEditDataChange: (data: Partial<EditData>) => void;
  projectMembers?: { id: string; fullName: string; role?: string }[];
}

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((id) => ({
  id,
  fullName: translatePriority(id),
}));

export default function TaskInfoSidebar({
  task,
  isEditing,
  editData,
  onEditDataChange,
  projectMembers = [],
}: TaskInfoSidebarProps) {
  const hover = useHoverCard();
  const { when, tone } = getDue(task);
  const state = getTaskState(task);

  if (isEditing) {
    return (
      <aside className="space-y-4">
        <h2 className="text-[17px] font-semibold">Thông tin</h2>
        <SelectDropdown
          label="Trạng thái"
          options={TASK_STATUSES}
          value={editData.status}
          onChange={(status) => onEditDataChange({ status })}
        />
        <SelectDropdown
          label="Mức độ ưu tiên"
          options={PRIORITIES}
          value={editData.priority}
          onChange={(priority) => onEditDataChange({ priority })}
        />
        <SelectDropdown
          label="Người được giao"
          options={projectMembers.map(({ id, fullName, role }) => ({
            id,
            fullName: role ? `${fullName} (${role})` : fullName,
          }))}
          value={editData.assigneeId}
          onChange={(assigneeId) => onEditDataChange({ assigneeId })}
          placeholder="Chọn người được giao"
        />
        <DatePicker
          label="Hạn nộp"
          value={editData.dueDate || null}
          onChange={(value) => onEditDataChange({ dueDate: value || '' })}
          placeholder="Chưa đặt hạn"
        />
      </aside>
    );
  }

  return (
    <aside className="space-y-8">
      <section>
        <h2 className="mb-1.5 text-[17px] font-semibold">Người làm</h2>
        <div className="member" tabIndex={0} {...hover(<PersonCard person={task.assignee} />)}>
          <Avatar name={task.assignee.fullName} />
          <span className="min-w-0 break-words">{task.assignee.fullName}</span>
        </div>
      </section>
      <section>
        <h2 className="mb-2 text-[17px] font-semibold">Thông tin</h2>
        <dl className="kv">
          <dt>Trạng thái</dt>
          <dd>{STATE_LABELS[state]}</dd>
          <dt>Hạn nộp</dt>
          <dd>
            {task.dueDate ? formatDay(getDueDateEnd(task.dueDate)) : 'Chưa đặt'}
            {tone && <span className={`row-when ${tone} block`}>{when}</span>}
          </dd>
          <dt>Ưu tiên</dt>
          <dd>{translatePriority(task.priority)}</dd>
          <dt>Số lần nộp</dt>
          <dd>{task.submissions.length}</dd>
          <dt>Tạo lúc</dt>
          <dd>{formatDateTime(task.createdAt)}</dd>
          {task.completedAt && (
            <>
              <dt>Duyệt lúc</dt>
              <dd>{formatDateTime(task.completedAt)}</dd>
            </>
          )}
        </dl>
      </section>
      {task.labels && task.labels.length > 0 && (
        <section>
          <h2 className="mb-2 text-[17px] font-semibold">Nhãn</h2>
          <div className="flex flex-wrap gap-2">
            {task.labels.map((label) => (
              <Chip key={label.id}>{label.name}</Chip>
            ))}
          </div>
        </section>
      )}
    </aside>
  );
}
