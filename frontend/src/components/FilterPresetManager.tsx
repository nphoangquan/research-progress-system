import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { getErrorMessage } from '../utils/errorUtils';
import { Field } from './ui/Field';
import Modal from './ui/Modal';
import { askConfirm } from './ui/Confirm';

interface FilterPreset {
  id: string;
  name: string;
  description?: string;
  filters: any;
  isPublic: boolean;
  isOwner: boolean;
  createdBy: string;
}

interface FilterPresetManagerProps {
  currentFilters: any;
  onApplyPreset: (filters: any) => void;
}

/** Saved filters of the task list */
export default function FilterPresetManager({
  currentFilters,
  onApplyPreset,
}: FilterPresetManagerProps) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [editing, setEditing] = useState<FilterPreset | 'new' | null>(null);

  const { data: presets, isError } = useQuery<FilterPreset[]>({
    queryKey: ['filterPresets', 'task'],
    queryFn: async () => (await api.get('/filters?entityType=task')).data.presets,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['filterPresets', 'task'] });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/filters/${id}`),
    onSuccess: () => {
      refresh();
      toast.success('Đã xóa bộ lọc');
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể xóa bộ lọc')),
  });

  const close = () => {
    setIsOpen(false);
    setEditing(null);
  };

  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} className="btn-secondary">
        Bộ lọc đã lưu{presets && presets.length > 0 && ` (${presets.length})`}
      </button>

      {isOpen && (
        <Modal
          size="md"
          title={
            editing === 'new'
              ? 'Lưu bộ lọc đang dùng'
              : editing
                ? 'Đổi tên bộ lọc'
                : 'Bộ lọc đã lưu'
          }
          onClose={close}
        >
          {editing ? (
            <PresetForm
              preset={editing === 'new' ? undefined : editing}
              filters={currentFilters}
              onDone={() => {
                refresh();
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <>
              <div className="modal-body">
                {!presets || presets.length === 0 ? (
                  <p className="text-gray-600">
                    {isError
                      ? 'Không tải được bộ lọc đã lưu.'
                      : !presets
                        ? 'Đang tải...'
                        : 'Chưa có bộ lọc nào. Đặt bộ lọc ở danh sách nhiệm vụ rồi lưu lại để dùng sau.'}
                  </p>
                ) : (
                  <ul className="border-t border-gray-200">
                    {presets.map((preset) => (
                      <li
                        key={preset.id}
                        className="flex items-start gap-1 border-b border-gray-200 py-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onApplyPreset(preset.filters);
                            close();
                            toast.success(`Đang lọc theo "${preset.name}"`);
                          }}
                          className="min-w-0 flex-1 py-1.5 text-left"
                        >
                          <span className="hv break-words font-medium">{preset.name}</span>
                          {[
                            preset.description,
                            preset.isPublic && 'Mọi người dùng được',
                            !preset.isOwner && `${preset.createdBy} tạo`,
                          ]
                            .filter(Boolean)
                            .map((text) => (
                              <span
                                key={String(text)}
                                className="block break-words text-sm text-gray-600"
                              >
                                {text}
                              </span>
                            ))}
                        </button>
                        {preset.isOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditing(preset)}
                              aria-label={`Đổi tên: ${preset.name}`}
                              title="Đổi tên"
                              className="iconbtn"
                            >
                              <Edit aria-hidden className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const isSure = await askConfirm({
                                  title: `Xóa bộ lọc “${preset.name}”?`,
                                  text: 'Chỉ mất bộ lọc đã lưu, các nhiệm vụ giữ nguyên.',
                                  action: 'Xóa bộ lọc',
                                  danger: true,
                                });
                                if (isSure) deleteMutation.mutate(preset.id);
                              }}
                              aria-label={`Xóa: ${preset.name}`}
                              title="Xóa"
                              className="iconbtn hover:text-error-700"
                            >
                              <Trash2 aria-hidden className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="modal-foot">
                <button type="button" onClick={close} className="btn-secondary">
                  Đóng
                </button>
                <button type="button" onClick={() => setEditing('new')} className="btn-primary">
                  Lưu bộ lọc đang dùng
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}

interface PresetFormProps {
  preset?: FilterPreset; // Without one it saves the filters as a new preset
  filters: any;
  onDone: () => void;
  onCancel: () => void;
}

function PresetForm({ preset, filters, onDone, onCancel }: PresetFormProps) {
  const [name, setName] = useState(preset?.name ?? '');
  const [description, setDescription] = useState(preset?.description ?? '');

  const saveMutation = useMutation({
    mutationFn: (): Promise<unknown> =>
      preset
        ? api.put(`/filters/${preset.id}`, { name, description })
        : api.post('/filters', { name, description, filters, entityType: 'task' }),
    onSuccess: () => {
      toast.success('Đã lưu bộ lọc');
      onDone();
    },
    onError: (error) => toast.error(getErrorMessage(error, 'Không thể lưu bộ lọc')),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveMutation.mutate();
  };

  return (
    <form onSubmit={handleSubmit} className="contents">
      <div className="modal-body space-y-4">
        <Field label="Tên bộ lọc" required>
          <input
            type="text"
            autoFocus
            required
            pattern=".*\S.*"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Mô tả">
          <textarea
            rows={2}
            className="input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </div>
      <div className="modal-foot">
        <button type="button" onClick={onCancel} className="btn-secondary">
          Quay lại
        </button>
        <button type="submit" disabled={saveMutation.isPending} className="btn-primary">
          {saveMutation.isPending ? 'Đang lưu...' : 'Lưu'}
        </button>
      </div>
    </form>
  );
}
