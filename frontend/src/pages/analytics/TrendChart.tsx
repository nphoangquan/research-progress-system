import { useHoverCard } from '../../components/ui/HoverCard';
import { formatDay, formatNumber } from '../../utils/taskUtils';
import type { AnalyticsData, TimeRange } from './types';

const DAY = 24 * 60 * 60 * 1000;
const DAYS_PER_BAR: Record<TimeRange, number> = { week: 1, month: 1, quarter: 7, year: 30 };
const PER_BAR: Record<TimeRange, string> = {
  week: 'một ngày',
  month: 'một ngày',
  quarter: 'một tuần',
  year: 'một tháng',
};

interface TrendChartProps {
  title: string;
  unit: string;
  points: { date: string; count: number }[]; // Days without anything are left out
  timeRange: AnalyticsData['timeRange'];
}

/** How many a day, a week or a month, with the empty ones drawn as empty */
export default function TrendChart({ title, unit, points, timeRange }: TrendChartProps) {
  const hover = useHoverCard();
  const size = DAYS_PER_BAR[timeRange.period as TimeRange] * DAY;
  const start = new Date(timeRange.start).setHours(0, 0, 0, 0);
  const end = new Date(timeRange.end).getTime();
  const bars = Array.from({ length: Math.ceil((end - start) / size) }, (_, index) => ({
    from: new Date(start + index * size),
    to: new Date(Math.min(start + (index + 1) * size - DAY, end)),
    count: 0,
  }));
  for (const { date, count } of points) {
    const index = Math.floor((new Date(`${date}T00:00`).getTime() - start) / size);
    bars[Math.max(0, Math.min(bars.length - 1, index))].count += count;
  }
  const total = bars.reduce((sum, { count }) => sum + count, 0);
  const highest = Math.max(1, ...bars.map(({ count }) => count));
  const shortDay = (date: Date) => formatDay(date).slice(0, 5);

  return (
    <section>
      <h3 className="font-medium">{title}</h3>
      <p className="text-sm text-gray-500">
        {total === 0
          ? 'Không có trong kỳ này'
          : `${formatNumber(total)} trong kỳ. Mỗi cột là ${PER_BAR[timeRange.period as TimeRange]}, cao nhất ${formatNumber(highest)}.`}
      </p>
      <ol className="trend">
        {bars.map(({ from, to, count }, index) => {
          const when = size > DAY ? `${shortDay(from)} đến ${shortDay(to)}` : shortDay(from);
          return (
            <li
              key={index}
              aria-label={`${when}: ${count} ${unit}`}
              {...hover(
                <>
                  <p className="hc-title">
                    {formatNumber(count)} {unit}
                  </p>
                  <p className="hc-muted">{when}</p>
                </>,
              )}
            >
              {count > 0 && <span style={{ height: `${(count / highest) * 100}%` }} />}
            </li>
          );
        })}
      </ol>
      <div aria-hidden className="mt-1.5 flex justify-between text-[13px] text-gray-500">
        <span>{shortDay(new Date(start))}</span>
        <span>Hôm nay</span>
      </div>
    </section>
  );
}
