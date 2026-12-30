import type { ReactNode } from 'react';
import type { TaskState } from '../../utils/track';

const SHAPES: Record<TaskState, ReactNode> = {
  done: (
    <>
      <circle cx="10" cy="10" r="9" fill="var(--pri)" stroke="var(--pri)" />
      <path className="tick" d="M6 10.2l2.8 2.8L14 7.6" stroke="var(--onp)" />
    </>
  ),
  wait: (
    <>
      <circle cx="10" cy="10" r="9" fill="var(--wait)" stroke="var(--wait)" />
      <path d="M10 5.6V10l3 1.8" stroke="#2e1f00" />
    </>
  ),
  late: (
    <>
      <circle cx="10" cy="10" r="9" fill="var(--late)" stroke="var(--late)" />
      <path d="M10 5.5v5M10 14.2v.1" stroke="#fff" />
    </>
  ),
  back: (
    <>
      <circle cx="10" cy="10" r="9" fill="var(--white)" stroke="var(--late-ink)" />
      <path d="M8.2 6.6L5.8 9l2.4 2.4M6 9h5a2.6 2.6 0 010 5.2h-1" stroke="var(--late-ink)" />
    </>
  ),
  doing: (
    <>
      <circle cx="10" cy="10" r="9" fill="var(--white)" stroke="var(--pri)" />
      <circle cx="10" cy="10" r="3.6" fill="var(--pri)" stroke="none" />
    </>
  ),
  todo: <circle cx="10" cy="10" r="8" fill="var(--white)" stroke="var(--line2)" />,
};

interface StateMarkProps {
  state: TaskState;
  size?: number;
}

/** Each state has its own shape, so the marks can be told apart without colour */
export default function StateMark({ state, size = 20 }: StateMarkProps) {
  return (
    <svg
      aria-hidden
      className="mk"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {SHAPES[state]}
    </svg>
  );
}
