import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { MouseEvent } from 'react';
import type { TrackProject, TrackTask } from '../../types/track';
import { useDropdown } from '../../hooks/useDropdown';
import { useElementWidth } from '../../hooks/useElementWidth';
import {
  STATE_LABELS,
  countStates,
  getMonths,
  getScale,
  getTaskState,
  layoutTrack,
} from '../../utils/track';
import { MAX_SHOWN } from '../../utils/match';
import { formatDay, formatNumber, getDueDateEnd } from '../../utils/taskUtils';
import type { Scale } from '../../utils/track';
import { openWithTransition } from '../../utils/viewTransition';
import Avatar, { shortName } from '../ui/Avatar';
import { useHoverCard } from '../ui/HoverCard';
import StateMark from '../ui/StateMark';
import { ManyCard, NamesCard, PersonCard, ProjectCard, TaskCard } from './TrackCards';
import { translateProjectStatus } from '../../pages/analytics/utils';

const loadDetailPage = () => import('../../pages/projects/ProjectDetail');

interface ProjectTrackProps {
  project: TrackProject;
  scale: Scale;
  width: number;
  onOpenTask: (taskId: string) => void;
  personId?: string | null; // Only this person's marks keep their colour
  taskId?: string | null; // This mark stands out
  draw?: boolean;
}

/** A project from start to end: what should be done by today, and each task at its due date */
export function ProjectTrack({
  project,
  scale,
  width,
  onOpenTask,
  personId,
  taskId,
  draw,
}: ProjectTrackProps) {
  const hover = useHoverCard();
  if (width === 0) return <div className="track" />;

  const { start, end, now, run, marks } = layoutTrack(project, scale, width);
  return (
    <div
      className={`track ${draw ? 'draw' : ''}`}
      style={{ viewTransitionName: `track-${project.id}` }}
    >
      <div className="track-band" style={{ left: `${start}%`, width: `${end - start}%` }} />
      <div className="track-run" style={{ left: `${start}%`, width: `${run - start}%` }} />
      <div className="track-now" style={{ left: `${now}%` }} />
      {marks.map(({ tasks, at }) => {
        const [task] = tasks;
        if (tasks.length > 1) {
          return (
            <ManyMark
              key={task.id}
              tasks={tasks}
              left={(at / 100) * width}
              width={width}
              isFaded={Boolean(personId) && !tasks.some(({ assignee }) => assignee.id === personId)}
              isHot={tasks.some(({ id }) => id === taskId)}
              onOpenTask={onOpenTask}
            />
          );
        }
        const state = getTaskState(task);
        const isFaded = personId && personId !== task.assignee.id;
        return (
          <button
            key={task.id}
            type="button"
            onClick={() => onOpenTask(task.id)}
            aria-label={`${task.title}, ${STATE_LABELS[state]}`}
            className={`pt ${isFaded ? 'dim' : ''} ${taskId === task.id ? 'hot' : ''}`}
            style={{ left: `${at}%` }}
            {...hover(<TaskCard task={task} lecturer={project.lecturer.fullName} />)}
          >
            <StateMark state={state} />
          </button>
        );
      })}
    </div>
  );
}

const LIST_WIDTH = 300; // Same as .track .pop in design.css

interface ManyMarkProps {
  tasks: TrackTask[];
  left: number;
  width: number;
  isFaded: boolean;
  isHot: boolean;
  onOpenTask: (taskId: string) => void;
}

/** Tasks due so close together that their marks would cover each other: a count that opens a list */
function ManyMark({ tasks, left, width, isFaded, isHot, onOpenTask }: ManyMarkProps) {
  const hover = useHoverCard();
  const { isOpen, setIsOpen, close, rootProps } = useDropdown();
  const states = countStates(tasks);
  return (
    <div {...rootProps}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`${tasks.length} nhiệm vụ sát ngày nhau, ${states
          .map(({ state, count }) => `${count} ${STATE_LABELS[state].toLocaleLowerCase('vi')}`)
          .join(', ')}`}
        onClick={() => setIsOpen(!isOpen)}
        className={`pt many ${states[0].state} ${isFaded ? 'dim' : ''} ${isHot ? 'hot' : ''}`}
        style={{ left }}
        {...hover(<ManyCard tasks={tasks} />)}
      >
        {tasks.length > 99 ? '99+' : tasks.length}
      </button>
      {isOpen && (
        <div
          className="pop raised"
          style={{ left: Math.max(0, Math.min(width - LIST_WIDTH, left - 20)) }}
        >
          <div role="listbox" aria-label="Nhiệm vụ sát ngày nhau">
            {tasks.slice(0, MAX_SHOWN).map((task) => (
              <button
                key={task.id}
                type="button"
                role="option"
                aria-selected={false}
                tabIndex={-1}
                className="opt"
                onClick={() => {
                  close();
                  onOpenTask(task.id);
                }}
              >
                <StateMark state={getTaskState(task)} size={18} />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-words">{task.title}</span>
                  <span className="text-sm text-gray-600">
                    {shortName(task.assignee.fullName)},{' '}
                    {formatDay(getDueDateEnd(task.dueDate!)).slice(0, 5)}
                  </span>
                </span>
              </button>
            ))}
          </div>
          {tasks.length > MAX_SHOWN && (
            <p className="px-2.5 py-2 text-sm text-gray-600">
              Còn {formatNumber(tasks.length - MAX_SHOWN)} việc nữa trong danh sách nhiệm vụ của dự
              án.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function TrackAxis({ scale, width }: { scale: Scale; width: number }) {
  if (width === 0) return null;
  const { months, now } = getMonths(scale, width);
  return (
    <>
      {months.map(({ label, at }) => (
        <span key={at} style={{ left: `${at}%` }}>
          {label}
        </span>
      ))}
      <span className="axis-now" style={{ left: `${now}%` }}>
        Hôm nay
      </span>
    </>
  );
}

const MAX_AVATARS = 5;

interface LaneProps extends Omit<ProjectTrackProps, 'personId' | 'taskId'> {
  onOpen: (path: string) => void;
}

function Lane({ project, onOpen, ...track }: LaneProps) {
  const [personId, setPersonId] = useState<string | null>(null);
  const hover = useHoverCard();
  const path = `/projects/${project.id}`;

  const handleClick = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest('a, button')) return; // They have their own work
    if (!window.getSelection()?.toString()) onOpen(path);
  };

  return (
    <li className="lane" onClick={handleClick}>
      <div className="lane-info">
        <Link
          to={path}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return; // A new tab
            event.preventDefault();
            onOpen(path);
          }}
          className="hv lane-name"
          {...hover(<ProjectCard project={project} />)}
        >
          {project.title}
        </Link>
        <div className="lane-people">
          {project.students.slice(0, MAX_AVATARS).map(({ student, role }) => {
            const card = hover(
              <PersonCard
                person={student}
                role={role === 'LEAD' ? 'Trưởng nhóm' : 'Sinh viên'}
                project={project}
              />,
            );
            return (
              <button
                key={student.id}
                type="button"
                aria-label={`${student.fullName}: xem phần việc trên đường tiến độ`}
                onPointerEnter={(event) => {
                  setPersonId(student.id);
                  card.onPointerEnter(event);
                }}
                onPointerLeave={() => {
                  setPersonId(null);
                  card.onPointerLeave();
                }}
                onFocus={(event) => {
                  setPersonId(student.id);
                  card.onFocus(event);
                }}
                onBlur={() => {
                  setPersonId(null);
                  card.onBlur();
                }}
              >
                <Avatar name={student.fullName} />
              </button>
            );
          })}
          {project.students.length > MAX_AVATARS && (
            <span
              className="more"
              {...hover(
                <NamesCard
                  names={project.students.slice(MAX_AVATARS).map(({ student }) => student.fullName)}
                />,
              )}
            >
              +{project.students.length - MAX_AVATARS}
            </span>
          )}
          {project.status !== 'IN_PROGRESS' && (
            <span className="lane-status">{translateProjectStatus(project.status)}</span>
          )}
        </div>
      </div>
      <ProjectTrack project={project} personId={personId} {...track} />
      <div className="lane-percent">{project.progress}%</div>
    </li>
  );
}

interface ProjectLanesProps {
  projects: TrackProject[];
  onOpenTask: (taskId: string) => void;
}

/** One row per project, all on the same time axis, so their pace can be compared */
export default function ProjectLanes({ projects, onOpenTask }: ProjectLanesProps) {
  const navigate = useNavigate();
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const scale = getScale(projects);
  const isFirstDraw = useRef(true);

  useEffect(() => {
    isFirstDraw.current = false;
    void loadDetailPage(); // Ready before it is opened, so the track can move over in one go
  }, []);

  return (
    <div>
      <div className="axis" aria-hidden>
        <span />
        <div ref={ref} className="axis-months">
          <TrackAxis scale={scale} width={width} />
        </div>
        <span />
      </div>
      <ul>
        {projects.map((project) => (
          <Lane
            key={project.id}
            project={project}
            scale={scale}
            width={width}
            onOpenTask={onOpenTask}
            onOpen={(path) => openWithTransition(navigate, path)}
            draw={isFirstDraw.current}
          />
        ))}
      </ul>
    </div>
  );
}
