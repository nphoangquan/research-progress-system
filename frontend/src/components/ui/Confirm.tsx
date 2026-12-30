import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { CircleHelp, Trash2 } from 'lucide-react';
import Modal from './Modal';

interface Question {
  title: string;
  text?: ReactNode; // What happens, and whether it can be undone
  action: string; // The button that does it: "Xóa nhiệm vụ", not "OK"
  danger?: boolean;
}

type Asked = Question & { answer: (isYes: boolean) => void };

let ask: ((question: Asked) => void) | null = null;

/** if (await askConfirm({ ... })) doIt() */
export const askConfirm = (question: Question) =>
  new Promise<boolean>((answer) => {
    if (ask) ask({ ...question, answer });
    else answer(false);
  });

export const deleteTaskQuestion = (title: string): Question => ({
  title: 'Xóa nhiệm vụ này?',
  text: `${title} mất cùng bài nộp, điểm và bình luận. Không khôi phục được.`,
  action: 'Xóa nhiệm vụ',
  danger: true,
});

/** Once, in App */
export default function ConfirmHost() {
  const [asked, setAsked] = useState<Asked | null>(null);
  useEffect(() => {
    ask = setAsked;
    return () => {
      ask = null;
    };
  }, []);
  if (!asked) return null;

  const { title, text, action, danger } = asked;
  const reply = (isYes: boolean) => {
    setAsked(null);
    asked.answer(isYes);
  };
  const Icon = danger ? Trash2 : CircleHelp;

  return (
    <Modal
      title={title}
      icon={<Icon className="h-5 w-5" />}
      tone={danger ? 'danger' : undefined}
      onClose={() => reply(false)}
    >
      {text && <div className="modal-body break-words text-gray-700">{text}</div>}
      <div className="modal-foot">
        {/* Enter presses the button in focus: a deletion takes a deliberate move first */}
        <button
          type="button"
          autoFocus={danger}
          onClick={() => reply(false)}
          className="btn-secondary"
        >
          Hủy
        </button>
        <button
          type="button"
          autoFocus={!danger}
          onClick={() => reply(true)}
          className={danger ? 'btn-danger' : 'btn-primary'}
        >
          {action}
        </button>
      </div>
    </Modal>
  );
}
