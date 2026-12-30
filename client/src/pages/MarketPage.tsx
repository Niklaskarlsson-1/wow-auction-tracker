import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { MarketRow } from '@ah/shared';
import { MarketTable, type SortKey } from '../components/MarketTable.tsx';
import { Change, Empty, ErrorBox, ItemLink, Loading, Money } from '../components/ui.tsx';
import { compact, timeAgo } from '../lib/format.ts';
import { useMarket, useOverview } from '../lib/queries.ts';
import { useTitle } from '../lib/useTitle.ts';

const PAGE_SIZE = 25;
const SORTS: SortKey[] = ['value', 'price', 'change', 'quantity', 'name'];

export function MarketPage() {
  const [params, setParams] = useSearchParams();
  const sort = (SORTS as string[]).includes(params.get('sort') ?? '') ? (params.get('sort') as SortKey) : 'value';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);

  useTitle('EU auction house prices');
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
      <header>
        <h1>{o?.snapshotAt && o.source === 'demo' ? 'Demo market prices' : 'EU auction house prices'}</h1>
        <p className="lead">
          {o?.snapshotAt
            ? `Updated ${timeAgo(o.snapshotAt)}. ${o.itemCount.toLocaleString('en-US')} items and ${compact(o.totalQuantity)} units listed.`
            : 'Commodity prices in World of Warcraft.'}
        </p>
      </header>

      <ErrorBox error={overview.error} />
      {o && !o.snapshotAt && <Empty>No prices yet. The first fetch fills this page in.</Empty>}

      {/* Takes up its space while loading, so the table below doesn't jump. */}
      {(overview.isPending || (o && (o.gainers.length > 0 || o.losers.length > 0))) && (
        <div className="movers" aria-busy={overview.isPending}>
          <Movers title="Up most in 24 hours" rows={o?.gainers} />
          <Movers title="Down most in 24 hours" rows={o?.losers} />
        </div>
      )}

      <section className="all-items">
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
        {market.isPending && <Loading tall />}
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
              <button className="button small" disabled={page <= 1} onClick={() => update({ page: page - 1 > 1 ? String(page - 1) : null })}>
                Previous
              </button>
              <span className="muted">
                Page {page} of {pages}
              </span>
              <button className="button small" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>
                Next
              </button>
            </nav>
          </>
        )}
      </section>
    </div>
  );
}

function Movers({ title, rows }: { title: string; rows?: MarketRow[] }) {
  return (
    <section>
      <h2>{title}</h2>
      {rows?.length === 0 && <p className="muted">Nothing moved much.</p>}
      <ol>
        {rows?.map((r) => (
          <li key={r.id}>
            <ItemLink item={r} />
            <Money copper={r.marketPrice} />
            <Change value={r.change24h} />
          </li>
        ))}
      </ol>
    </section>
  );
}
