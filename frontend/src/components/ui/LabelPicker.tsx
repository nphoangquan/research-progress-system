import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { createLabel, getLabels, labelNameError } from '../../lib/labelApi';
import { getErrorMessage } from '../../utils/errorUtils';
import MultiSelectDropdown from './MultiSelectDropdown';

interface LabelPickerProps {
  projectId?: string;
  selectedLabelIds: string[];
  onSelectionChange: (labelIds: string[]) => void;
  allowCreate?: boolean;
  placeholder?: string;
}

export default function LabelPicker({
  projectId,
  selectedLabelIds,
  onSelectionChange,
  allowCreate,
  placeholder,
}: LabelPickerProps) {
  const queryClient = useQueryClient();
  const { data: labels } = useQuery({
    queryKey: ['labels', projectId],
    queryFn: () => getLabels(projectId),
  });

  const createMutation = useMutation({
    mutationFn: (name: string) => createLabel({ name, projectId: projectId ?? null }),
    onSuccess: async (label) => {
      await queryClient.invalidateQueries({ queryKey: ['labels'] });
      onSelectionChange([...selectedLabelIds, label.id]);
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể tạo nhãn')),
  });

  return (
    <MultiSelectDropdown
      label="Nhãn"
      placeholder={placeholder}
      options={labels?.map(({ id, name }) => ({ id, fullName: name }))}
      selectedIds={selectedLabelIds}
      onChange={onSelectionChange}
      onCreate={
        allowCreate
          ? (name) => {
              const error = labelNameError(name);
              if (error) toast.error(error);
              else createMutation.mutate(name);
            }
          : undefined
      }
    />
  );
}
