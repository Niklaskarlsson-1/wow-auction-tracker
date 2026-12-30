import type { HourPrice } from '@ah/shared';
import { average, buyTimes, cheapest, enoughData, type TimeGroup } from '../lib/buyTimes.ts';
import { Empty, Money } from './ui.tsx';

/** Compares the typical price between weekdays and between parts of the day, in the viewer's time zone. */
export function BuyTimes({ hours }: { hours: HourPrice[] }) {
  const { days, parts, checks } = buyTimes(hours);
  if (!enoughData(parts)) return <Empty>Needs more price history first.</Empty>;

  return (
    <>
      <p className="muted">
        Typical lowest price over the last two weeks, from {checks} price checks. Times are in your time zone.
      </p>
      <TimeTable title="Time of day" groups={parts} />
      {enoughData(days) && <TimeTable title="Weekday" groups={days} />}
    </>
  );
}

const signed = (percent: number) => `${percent > 0 ? '+' : ''}${percent.toFixed(1).replace('-', '−')}%`;

function TimeTable({ title, groups }: { title: string; groups: TimeGroup[] }) {
  const best = cheapest(groups);
  const mean = average(groups);
  return (
    <table className="times">
      <caption>
        {best ? (
          <>
            Cheapest: <strong>{best.label}</strong>, {best.below}% below average
          </>
        ) : (
          `${title}: about the same price`
        )}
      </caption>
      <thead className="visually-hidden">
        <tr>
          <th scope="col">{title}</th>
          <th scope="col">Typical price</th>
          <th scope="col">Compared with the average</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) => (
          <tr key={g.label} className={g.label === best?.label ? 'best' : undefined}>
            <th scope="row">{g.label}</th>
            <td className="num">
              <Money copper={g.price === null ? null : Math.round(g.price)} />
            </td>
            <td className="num muted">{g.price === null ? '–' : signed((g.price / mean - 1) * 100)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
