import { User } from './auth';

export interface ProjectStudent {
  id: string;
  role: 'LEAD' | 'MEMBER';
  joinedAt: string;
  student: Pick<User, 'id' | 'fullName' | 'email' | 'studentId'>;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  lecturerId: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'UNDER_REVIEW' | 'COMPLETED' | 'CANCELLED';
  startDate: string;
  endDate?: string;
  progress: number;
  createdAt: string;
  updatedAt: string;
  lecturer: Pick<User, 'id' | 'fullName' | 'email'>;
  students: ProjectStudent[];
  _count: {
    tasks: number;
    documents: number;
  };
}
