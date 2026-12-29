import { useRef } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { TaskState } from '../../utils/track';
import type { TrackProject, TrackTask } from '../../types/track';
import Avatar, { shortName } from '../ui/Avatar';
import { useHoverCard } from '../ui/HoverCard';
import StateMark from '../ui/StateMark';
import { DueCard, PersonCard, TaskCard } from './TrackCards';

/** Rows with one solid highlight that glides to the row under the pointer. tools: a wider last column */
export function RowList({ tools, children }: { tools?: boolean; children: ReactNode }) {
  const glideRef = useRef<HTMLLIElement>(null);

  const handlePointerOver = (event: MouseEvent) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('.row');
    const glide = glideRef.current;
    if (!row || !glide) return;
    const isFirst = glide.style.display !== 'block';
    if (isFirst) {
      glide.style.transition = 'none';
      glide.style.display = 'block';
    }
    glide.style.transform = `translateY(${row.offsetTop}px)`;
    glide.style.height = `${row.offsetHeight - 1}px`;
    if (isFirst) {
      void glide.offsetHeight;
      glide.style.transition = '';
    }
  };

  return (
    <ul
      className={`rows ${tools ? 'rows-tools' : ''}`}
      onPointerOver={handlePointerOver}
      onPointerLeave={() => {
        if (glideRef.current) glideRef.current.style.display = '';
      }}
    >
      <li ref={glideRef} aria-hidden role="presentation" className="glide" />
      {children}
    </ul>
  );
}

interface TaskRowProps {
  task: TrackTask;
  state: TaskState;
  subtitle: ReactNode;
  when?: string;
  tone?: 'late' | 'soon';
  isOpen: boolean;
  isLeaving?: boolean;
  lecturer?: string;
  project?: TrackProject;
  onOpen: () => void;
  onHover?: (isOver: boolean) => void;
  children: ReactNode; // The last column
}

/** A task in a list. A click opens the side panel, a new tab opens the full page */
export default function TaskRow({
  task,
  state,
  subtitle,
  when,
  tone,
  isOpen,
  isLeaving,
  lecturer,
  project,
  onOpen,
  onHover,
  children,
}: TaskRowProps) {
  const hover = useHoverCard();

  const handleClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (target.closest('a')) event.preventDefault();
    else if (window.getSelection()?.toString()) return;
    onOpen();
  };

  return (
    <li
      className={`row ${isOpen ? 'on' : ''} ${isLeaving ? 'leaving' : ''}`}
      onClick={handleClick}
      onPointerEnter={() => onHover?.(true)}
      onPointerLeave={() => onHover?.(false)}
    >
      <StateMark state={state} />
      <div className="min-w-0">
        <Link
          to={`/tasks/${task.id}`}
          className="hv row-title"
          {...hover(<TaskCard task={task} lecturer={lecturer} />)}
        >
          {task.title}
        </Link>
        <div className="row-sub">{subtitle}</div>
      </div>
      <span className="row-who">
        <span className="who" {...hover(<PersonCard person={task.assignee} project={project} />)}>
          <Avatar name={task.assignee.fullName} />
          <span className="truncate">{shortName(task.assignee.fullName)}</span>
        </span>
      </span>
      <span className={`row-when ${tone ?? ''}`}>
        {when && <span {...(task.dueDate && hover(<DueCard task={task} />))}>{when}</span>}
      </span>
      <span className="row-act">{children}</span>
    </li>
  );
}
