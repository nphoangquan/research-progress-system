import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Check } from './Field';
import Modal from './Modal';
import { SearchField } from './Page';
import Chip from './Chip';
import { MAX_SHOWN, getMatcher } from '../../utils/match';
import { formatNumber } from '../../utils/taskUtils';

export interface PickerItem {
  id: string;
  name: string;
  detail: string; // Under the name, and searched as well
}

interface PickerProps {
  label?: string;
  what: string; // "dự án", "giảng viên"...
  placeholder: string; // What stands there while nothing is chosen
  items?: PickerItem[];
  isError: boolean;
  selected: string[];
  onChange: (ids: string[]) => void;
  error?: string;
  required?: boolean;
}

/** Chooses several out of a long list: in a dialog, with a search field, kept only on "Chọn" */
export default function Picker({
  label,
  what,
  placeholder,
  items,
  isError,
  selected,
  onChange,
  error,
  required,
}: PickerProps) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const chosen = items?.filter((item) => selected.includes(item.id)) ?? [];

  return (
    <div>
      {label && (
        <span id={`${id}-label`} className="mb-1.5 block text-sm font-medium text-gray-700">
          {label}
          {required && ' *'}
        </span>
      )}
      <button
        type="button"
        id={id}
        aria-haspopup="dialog"
        aria-labelledby={label && `${id}-label ${id}`}
        onClick={() => setIsOpen(true)}
        className={`pick ${error ? 'bad' : ''}`}
      >
        <span className={`truncate ${selected.length === 0 ? 'text-gray-500' : ''}`}>
          {selected.length === 0
            ? placeholder
            : chosen.length === 1
              ? chosen[0].name
              : `${selected.length} ${what}`}
        </span>
        <ChevronDown aria-hidden />
      </button>
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-error-600">
          {error}
        </p>
      )}
      {isOpen && (
        <PickerDialog
          {...{ what, items, isError, selected }}
          onClose={() => setIsOpen(false)}
          onChoose={(ids) => {
            onChange(ids);
            setIsOpen(false);
          }}
        />
      )}
    </div>
  );
}

const MAX_CHIPS = 6;

interface PickerDialogProps extends Pick<PickerProps, 'what' | 'items' | 'isError' | 'selected'> {
  onClose: () => void;
  onChoose: (ids: string[]) => void;
}

function PickerDialog({ what, items, isError, selected, onClose, onChoose }: PickerDialogProps) {
  const [search, setSearch] = useState('');
  const [ids, setIds] = useState(selected);

  const matches = getMatcher(search);
  const found = items?.filter(({ name, detail }) => matches(name, detail)) ?? [];
  const shown = found.slice(0, MAX_SHOWN);
  const hidden = found.length - shown.length;
  const chosen = items?.filter(({ id }) => ids.includes(id)) ?? [];
  const isAllChosen = found.length > 0 && found.every(({ id }) => ids.includes(id));
  const toggle = (id: string, on: boolean) =>
    setIds(on ? [...ids, id] : ids.filter((other) => other !== id));

  return (
    <Modal
      title={`Chọn ${what}`}
      description={items && `${formatNumber(items.length)} ${what}. Gõ tên không cần dấu.`}
      size="md"
      onClose={onClose}
    >
      <div className="px-6 pb-3 max-sm:px-[18px]">
        <SearchField
          label={`Tìm ${what}`}
          value={search}
          onChange={setSearch}
          delay={0}
          autoFocus={window.matchMedia('(pointer: fine)').matches} // A phone would open its keyboard over the list
        />
        {chosen.length > 0 && (
          <div className="chosen">
            {chosen.slice(0, MAX_CHIPS).map(({ id, name }) => (
              <Chip key={id} onRemove={() => toggle(id, false)}>
                {name}
              </Chip>
            ))}
            {chosen.length > MAX_CHIPS && (
              <span className="self-center text-sm text-gray-600">
                và {formatNumber(chosen.length - MAX_CHIPS)} {what} nữa
              </span>
            )}
          </div>
        )}
      </div>

      <div className="pick-list">
        {found.length === 0 ? (
          <p role="status" className="px-2 py-5 text-gray-600">
            {isError
              ? `Không tải được danh sách ${what}. Đóng rồi thử lại.`
              : !items
                ? 'Đang tải...'
                : search
                  ? `Không có ${what} nào khớp.`
                  : `Chưa có ${what} nào.`}
          </p>
        ) : (
          shown.map(({ id, name, detail }) => (
            <div key={id} className="rounded-lg px-2 py-2 hover:bg-gray-50">
              <Check checked={ids.includes(id)} onChange={(checked) => toggle(id, checked)}>
                <span className="block break-words font-medium">{name}</span>
                <span className="block break-words text-sm text-gray-600">{detail}</span>
              </Check>
            </div>
          ))
        )}
        {hidden > 0 && (
          <p className="px-2 py-3 text-sm text-gray-600">
            Còn {formatNumber(hidden)} {what} nữa, gõ thêm để thu hẹp.
          </p>
        )}
      </div>

      <div className="modal-foot">
        {/* Only what is in view: nobody means to choose thousands they cannot see */}
        <button
          type="button"
          disabled={found.length === 0 || hidden > 0}
          title={hidden > 0 ? 'Thu hẹp danh sách trước đã' : undefined}
          onClick={() =>
            setIds(
              isAllChosen
                ? ids.filter((id) => !found.some((item) => item.id === id))
                : [...new Set([...ids, ...found.map(({ id }) => id)])],
            )
          }
          className="btn-ghost mr-auto"
        >
          {isAllChosen ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
        </button>
        <button type="button" onClick={onClose} className="btn-secondary">
          Hủy
        </button>
        <button type="button" onClick={() => onChoose(ids)} className="btn-primary">
          Chọn{ids.length > 0 && ` (${formatNumber(ids.length)})`}
        </button>
      </div>
    </Modal>
  );
}
