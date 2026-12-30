import { useQuery } from '@tanstack/react-query';
import { projectNamesQuery } from '../../lib/projectNames';
import { translateProjectStatus } from '../../pages/analytics/utils';
import Picker from './Picker';

interface ProjectPickerProps {
  label?: string;
  placeholder?: string;
  selectedProjects: string[];
  onSelectionChange: (projectIds: string[]) => void;
  error?: string;
  required?: boolean;
}

export default function ProjectPicker({
  placeholder = 'Tất cả dự án',
  selectedProjects,
  onSelectionChange,
  ...rest
}: ProjectPickerProps) {
  const { data, isError } = useQuery(projectNamesQuery);

  return (
    <Picker
      {...rest}
      what="dự án"
      placeholder={placeholder}
      items={data?.map(({ id, title, lecturer, status, progress }) => ({
        id,
        name: title,
        detail: `${lecturer.fullName}, ${translateProjectStatus(status).toLowerCase()} ${progress}%`,
      }))}
      isError={isError}
      selected={selectedProjects}
      onChange={onSelectionChange}
    />
  );
}
