import type { TrackProject, TrackTask } from '../types/track';
import { getDueDateEnd, isOverdue, translateTaskStatus } from './taskUtils';

export type TaskState = 'done' | 'wait' | 'late' | 'back' | 'doing' | 'todo';

export const STATE_LABELS: Record<TaskState, string> = {
  done: translateTaskStatus('COMPLETED'),
  wait: translateTaskStatus('REVIEW'),
  late: 'Quá hạn',
  back: 'Cần sửa lại',
  doing: translateTaskStatus('IN_PROGRESS'),
  todo: translateTaskStatus('TODO'),
};

/** Same rule as the server's queues: work that was sent back can still be handed in, so it is never late */
export const getTaskState = (
  task: Pick<TrackTask, 'status' | 'submittedAt' | 'dueDate'>,
): TaskState => {
  if (task.status === 'COMPLETED') return 'done';
  if (task.status === 'REVIEW') return 'wait';
  if (task.submittedAt) return 'back';
  if (isOverdue(task.dueDate, task.status)) return 'late';
  return task.status === 'IN_PROGRESS' ? 'doing' : 'todo';
};

const dayOf = (date: string) => getDueDateEnd(date).getTime();
const today = () => new Date().setHours(23, 59, 59, 999);

/** A project without an end date runs until its last due date */
const endOf = ({ startDate, endDate, tasks }: TrackProject) =>
  endDate
    ? dayOf(endDate)
    : Math.max(
        dayOf(startDate),
        today(),
        ...tasks.flatMap((t) => (t.dueDate ? dayOf(t.dueDate) : [])),
      );

export interface Scale {
  from: number;
  to: number;
  at: (time: number) => number; // Percent from the left
}

/** One time axis for all the given projects, today included */
export const getScale = (projects: TrackProject[]): Scale => {
  const times = projects.flatMap((project) => [
    dayOf(project.startDate),
    endOf(project),
    ...project.tasks.flatMap(({ dueDate }) => (dueDate ? dayOf(dueDate) : [])),
  ]);
  const from = Math.min(today(), ...times);
  const to = Math.max(today() + 1, ...times);
  const margin = (to - from) * 0.02;
  return {
    from,
    to,
    at: (time) => ((time - from + margin) / (to - from + 2 * margin)) * 100,
  };
};

const MARK_GAP = 22; // Pixels between two marks, a little more than their width
const COUNT_WIDTH = 32; // Of one mark that stands for many
const MAX_SPREAD = 3; // Neighbours that are still drawn one by one, side by side

interface MarkGroup {
  tasks: TrackTask[];
  sum: number; // Of the places the tasks should be at, in pixels
}

const groupWidth = ({ tasks }: MarkGroup) =>
  tasks.length > MAX_SPREAD ? COUNT_WIDTH : tasks.length * MARK_GAP;

/** As near to its dates as it fits on the track */
const groupCentre = (group: MarkGroup, width: number) => {
  const half = groupWidth(group) / 2;
  return Math.max(half, Math.min(width - half, group.sum / group.tasks.length));
};

/** Where everything on one project's track goes, in percent of its width in pixels */
export const layoutTrack = (project: TrackProject, scale: Scale, width: number) => {
  const start = scale.at(dayOf(project.startDate));
  const end = scale.at(endOf(project));
  const now = scale.at(today());
  const isOver = project.status === 'COMPLETED';

  // Tasks in the order of their dates; whatever would overlap joins its neighbour
  const groups: MarkGroup[] = [];
  for (const task of project.tasks
    .filter(({ dueDate }) => dueDate)
    .sort((a, b) => dayOf(a.dueDate!) - dayOf(b.dueDate!))) {
    groups.push({ tasks: [task], sum: (scale.at(dayOf(task.dueDate!)) * width) / 100 });
    while (groups.length > 1) {
      const [left, right] = groups.slice(-2);
      const gap = groupCentre(right, width) - groupCentre(left, width);
      if (gap >= (groupWidth(left) + groupWidth(right)) / 2 - 0.01) break;
      groups.splice(-2, 2, { tasks: [...left.tasks, ...right.tasks], sum: left.sum + right.sum });
    }
  }

  return {
    start,
    end,
    now,
    run: isOver ? end : Math.min(end, Math.max(start, now)),
    /** One task, or many that are too close together to tell apart */
    marks: groups.flatMap((group) => {
      const centre = groupCentre(group, width);
      const { tasks } = group;
      if (tasks.length > MAX_SPREAD) return [{ tasks, at: (centre / width) * 100 }];
      return tasks.map((task, index) => ({
        tasks: [task],
        at: ((centre + (index - (tasks.length - 1) / 2) * MARK_GAP) / width) * 100,
      }));
    }),
  };
};

const WORST_FIRST: TaskState[] = ['late', 'back', 'wait', 'doing', 'todo', 'done'];

/** How many of each state, the ones to worry about first */
export const countStates = (tasks: TrackTask[]) => {
  const states = tasks.map(getTaskState);
  return WORST_FIRST.map((state) => ({
    state,
    count: states.filter((other) => other === state).length,
  })).filter(({ count }) => count > 0);
};

/** First days of the months, leaving out names that would touch "Hôm nay" or each other */
export const getMonths = (scale: Scale, width: number) => {
  const step = width < 420 ? 3 : width < 620 ? 2 : 1;
  const now = scale.at(today());
  const months: { label: string; at: number }[] = [];
  const date = new Date(scale.from);
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  for (let i = 0; date.getTime() <= scale.to; i++, date.setMonth(date.getMonth() + 1)) {
    const at = scale.at(date.getTime());
    const fromToday = ((at - now) * width) / 100;
    if (i % step === 0 && at >= 0 && at < 95 && (fromToday > 36 || fromToday < -84)) {
      months.push({ label: `Thg ${date.getMonth() + 1}`, at });
    }
  }
  return { months, now };
};
