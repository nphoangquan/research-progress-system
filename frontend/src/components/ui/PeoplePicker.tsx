import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import api from '../../lib/axios';
import { translateRole } from '../../pages/analytics/utils';
import Picker from './Picker';

interface Person {
  id: string;
  fullName: string;
  email: string;
  role: 'ADMIN' | 'LECTURER' | 'STUDENT';
  studentId?: string;
  isActive?: boolean; // not every endpoint sends it
}

interface PeoplePickerProps {
  label: string;
  placeholder: string;
  selectedUsers: string[];
  onSelectionChange: (userIds: string[]) => void;
  projectId?: string; // Only the members of this project
  role?: Person['role'];
}

/** Students may only list the members of a project: without a projectId, do not show it to them */
export default function PeoplePicker({
  label,
  placeholder,
  selectedUsers,
  onSelectionChange,
  projectId,
  role,
}: PeoplePickerProps) {
  const user = useAuth().getCurrentUser();
  const { data, isError } = useQuery<Person[]>({
    queryKey: ['users', projectId, user?.role],
    queryFn: async () =>
      projectId
        ? (await api.get(`/users/project/${projectId}`)).data.users
        : (await api.get('/users')).data.users,
  });

  return (
    <Picker
      label={label}
      what={role ? translateRole(role).toLowerCase() : 'người'}
      placeholder={placeholder}
      items={data
        ?.filter((person) => !role || person.role === role)
        .map((person) => ({
          id: person.id,
          name: person.fullName,
          detail: [
            !role && translateRole(person.role),
            person.studentId,
            person.email,
            person.isActive === false && 'đã vô hiệu hóa',
          ]
            .filter(Boolean)
            .join(', '),
        }))}
      isError={isError}
      selected={selectedUsers}
      onChange={onSelectionChange}
    />
  );
}
