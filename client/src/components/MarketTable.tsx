import type { MarketRow } from '@ah/shared';
import { compact } from '../lib/format.ts';
import { Sparkline } from './charts.tsx';
import { Change, ItemLink, Money } from './ui.tsx';

export type SortKey = 'value' | 'price' | 'change' | 'quantity' | 'name';

const COLUMNS: { key: SortKey; label: string; numeric?: boolean }[] = [
  { key: 'name', label: 'Item' },
  { key: 'price', label: 'Lowest price', numeric: true },
  { key: 'quantity', label: 'Listed', numeric: true },
  { key: 'change', label: '24h', numeric: true },
];

interface Props {
  rows: MarketRow[];
  sort?: SortKey;
  onSort?: (key: SortKey) => void;
  caption: string;
}

/** Items with price, volume, 24h change of the market price and a 7-day trend. Column headers sort when onSort is given. */
export function MarketTable({ rows, sort, onSort, caption }: Props) {
  return (
    <table className="market-table">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th key={c.key} scope="col" className={c.numeric ? 'num' : ''} aria-sort={sort === c.key ? (c.key === 'name' ? 'ascending' : 'descending') : undefined}>
                {onSort ? (
                  <button className={`sort${sort === c.key ? ' active' : ''}`} onClick={() => onSort(c.key)}>
                    {c.label}
                    <span aria-hidden>{sort === c.key ? (c.key === 'name' ? ' ↑' : ' ↓') : ''}</span>
                  </button>
                ) : (
                  c.label
                )}
              </th>
            ))}
            <th scope="col" className="num spark-col">
              7 days
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <ItemLink item={r} />
              </td>
              <td className="num price">
                <Money copper={r.minPrice} />
              </td>
              <td className="num listed">
                {compact(r.quantity)}
                <span className="unit"> listed</span>
              </td>
              <td className="num">
                <Change value={r.change24h} />
              </td>
              <td className="num spark-col">
                <Sparkline values={r.sparkline} />
              </td>
            </tr>
          ))}
        </tbody>
    </table>
  );
}
