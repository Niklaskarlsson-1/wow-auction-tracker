import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { MarketRow } from '@ah/shared';
import { MarketTable, type SortKey } from '../components/MarketTable.tsx';
import { Change, Empty, ErrorBox, ItemLink, Loading, Money } from '../components/ui.tsx';
import { compact, timeAgo } from '../lib/format.ts';
import { useMarket, useOverview } from '../lib/queries.ts';

const PAGE_SIZE = 25;
const SORTS: SortKey[] = ['value', 'price', 'change', 'quantity', 'name'];

export function MarketPage() {
  const [params, setParams] = useSearchParams();
  const sort = (SORTS as string[]).includes(params.get('sort') ?? '') ? (params.get('sort') as SortKey) : 'value';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);

  const overview = useOverview();
  const market = useMarket({ q: q || undefined, sort, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });

  // Filters live in the address, so a search can be shared and survives a reload.
  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  }

  useEffect(() => {
    const t = setTimeout(() => text !== q && update({ q: text.trim() || null, page: null }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const o = overview.data;
  const pages = market.data ? Math.max(1, Math.ceil(market.data.total / PAGE_SIZE)) : 1;

  return (
    <div className="page wide">
      <header className="page-head">
        <div>
          <p className="eyebrow">{o?.snapshotAt ? (o.source === 'blizzard' ? 'EU commodities' : 'Demo market') : 'Auction house'}</p>
          <h1>Auction house prices</h1>
        </div>
        {o?.snapshotAt && (
          <p className="muted freshness">
            <span className="live-dot" aria-hidden /> Updated {timeAgo(o.snapshotAt)} · {o.itemCount.toLocaleString('en-US')} items ·{' '}
            {compact(o.totalQuantity)} units listed
          </p>
        )}
      </header>

      <ErrorBox error={overview.error} />
      {o && !o.snapshotAt && <Empty>No prices yet. The first fetch fills this page in.</Empty>}

      {o && (o.gainers.length > 0 || o.losers.length > 0) && (
        <section className="movers" aria-label="Biggest movers in the last 24 hours">
          <Movers title="Biggest gains · market price, 24h" rows={o.gainers} />
          <Movers title="Biggest drops · market price, 24h" rows={o.losers} />
        </section>
      )}

      <section className="card">
        <div className="toolbar">
          <h2>All items</h2>
          <label className="search">
            <span className="visually-hidden">Filter items</span>
            <input type="search" placeholder="Filter by name…" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <label className="sort-select">
            Sort by{' '}
            <select value={sort} onChange={(e) => update({ sort: e.target.value === 'value' ? null : e.target.value, page: null })}>
              <option value="value">Gold listed</option>
              <option value="price">Price</option>
              <option value="change">24h change</option>
              <option value="quantity">Quantity</option>
              <option value="name">Name</option>
            </select>
          </label>
        </div>
        {market.isPending && <Loading />}
        <ErrorBox error={market.error} />
        {market.data && market.data.rows.length === 0 && q && <Empty>No items match “{q}”.</Empty>}
        {market.data && market.data.rows.length === 0 && !q && o?.snapshotAt && <Empty>No items yet.</Empty>}
        {market.data && market.data.rows.length > 0 && (
          <>
            <MarketTable
              caption="Auction house items"
              rows={market.data.rows}
              sort={sort}
              onSort={(key) => update({ sort: key === 'value' ? null : key, page: null })}
            />
            <nav className="pager" aria-label="Pages">
              <button className="button small ghost" disabled={page <= 1} onClick={() => update({ page: page - 1 > 1 ? String(page - 1) : null })}>
                ← Previous
              </button>
              <span className="muted small">
                Page {page} of {pages} · {market.data.total} items
              </span>
              <button className="button small ghost" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>
                Next →
              </button>
            </nav>
          </>
        )}
      </section>
    </div>
  );
}

function Movers({ title, rows }: { title: string; rows: MarketRow[] }) {
  return (
    <div className="card movers-card">
      <h2>{title}</h2>
      {rows.length === 0 ? (
        <p className="muted small">Nothing moved much.</p>
      ) : (
        <ol>
          {rows.map((r) => (
            <li key={r.id}>
              <ItemLink item={r} />
              <Money copper={r.marketPrice} />
              <Change value={r.change24h} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
