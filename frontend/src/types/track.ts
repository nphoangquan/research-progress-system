import type { ExtensionRequest, Task, TaskGrade } from './task';
import type { Project } from './project';

export interface Person {
  id: string;
  fullName: string;
  email: string;
}

/** A task as a mark on its project's track, with what its hover card says */
export interface TrackTask {
  id: string;
  title: string;
  status: Task['status'];
  dueDate: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  assignee: Person;
  grade: Pick<TaskGrade, 'score' | 'feedback' | 'gradedAt'> | null;
  submissions: {
    feedback: string | null;
    reviewedAt: string | null;
    reviewer: { fullName: string } | null;
  }[]; // Only the latest one with feedback
  extensionRequests: Pick<ExtensionRequest, 'requestedDate' | 'reason' | 'approved'>[]; // Only the latest
  _count: { submissions: number };
}

export interface TrackProject {
  id: string;
  title: string;
  status: Project['status'] | 'ARCHIVED';
  progress: number;
  startDate: string;
  endDate: string | null;
  lecturer: Person;
  students: { role: string; student: Person }[];
  tasks: TrackTask[];
}
