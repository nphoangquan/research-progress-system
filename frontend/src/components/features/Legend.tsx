import type { TaskState } from '../../utils/track';
import { STATE_LABELS } from '../../utils/track';
import StateMark from '../ui/StateMark';

/** In the order work goes through them */
const MEANINGS: [TaskState, string][] = [
  ['todo', 'Đã giao, chưa ai động vào'],
  ['doing', 'Đang làm, chưa nộp'],
  ['wait', 'Đã nộp, đợi giảng viên'],
  ['back', 'Giảng viên trả lại kèm nhận xét'],
  ['done', 'Giảng viên đã duyệt'],
  ['late', 'Qua hạn mà chưa nộp'],
];

/** What the marks mean and how to read a track. In the top bar's help and on the help page */
export default function Legend() {
  return (
    <>
      <ul className="legend-list">
        {MEANINGS.map(([state, meaning]) => (
          <li key={state}>
            <StateMark state={state} />
            <span>
              <b>{STATE_LABELS[state]}</b>
              <span>{meaning}</span>
            </span>
          </li>
        ))}
      </ul>
      <div aria-hidden className="track mt-4">
        <span className="track-band" style={{ left: 0, right: 0 }} />
        <span className="track-run" style={{ left: 0, width: '58%' }} />
        <span className="track-now" style={{ left: '58%' }} />
        {(
          [
            ['done', 12],
            ['wait', 44],
            ['todo', 84],
          ] as const
        ).map(([state, left]) => (
          <span key={state} className="pt" style={{ left: `${left}%` }}>
            <StateMark state={state} />
          </span>
        ))}
        <span className="pt many" style={{ left: '28%' }}>
          5
        </span>
      </div>
      <p className="mt-2 text-sm text-gray-600">
        Vạch đứng là hôm nay, phần đậm là thời gian đã qua. Mốc có số là nhiều việc sát ngày nhau,
        bấm vào để xem từng việc.
      </p>
    </>
  );
}
