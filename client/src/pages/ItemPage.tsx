import { useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { formatGold, parseGold, RANGES, type Range } from '@ah/shared';
import { BuyTimes } from '../components/BuyTimes.tsx';
import { PriceChart } from '../components/charts.tsx';
import { Change, Empty, ErrorBox, ItemIcon, Loading, Money } from '../components/ui.tsx';
import { formatDateTime, QUALITY_LABEL, timeAgo } from '../lib/format.ts';
import { useCreateAlert, useHours, useHistory, useItem, useMe, useToggleWatch } from '../lib/queries.ts';
import { useTitle } from '../lib/useTitle.ts';

const HOUR = 3_600_000;
/** Prices normally arrive every few hours, and as one point per day in the longer ranges. */
const MAX_GAP: Record<Range, number> = { '24h': 18 * HOUR, '7d': 18 * HOUR, '30d': 36 * HOUR, '90d': 36 * HOUR };

export function ItemPage() {
  const id = Number(useParams().id);
  const [params, setParams] = useSearchParams();
  const range = (Object.keys(RANGES) as Range[]).includes(params.get('range') as Range) ? (params.get('range') as Range) : '7d';
  const item = useItem(id);
  const history = useHistory(id, range);
  const hours = useHours(id);
  useTitle(item.data?.item.name);
  const [showTable, setShowTable] = useState(false);

  if (item.isPending) return <Loading tall />;
  if (item.error || !item.data) {
    return (
      <div className="page narrow">
        <ErrorBox error={item.error} />
        <Link to="/">Back to the market</Link>
      </div>
    );
  }

  const { item: info, current, stats, watched } = item.data;

  return (
    <div className="page wide">
      <header className="item-head">
        <ItemIcon item={info} size={56} />
        <div>
          <h1 className={`item-name q-${info.quality.toLowerCase()}`}>{info.name}</h1>
          <p className="muted">
            {QUALITY_LABEL[info.quality] ?? info.quality} {(info.itemClass || 'commodity').toLowerCase()}
            {current && `, updated ${timeAgo(current.snapshotAt)}`}
          </p>
        </div>
        <WatchButton itemId={id} watched={watched} />
      </header>

      <div className="item-top">
        <dl className="price-facts" aria-label="Price summary">
          <Stat className="now" label="Lowest price" value={<Money copper={current?.minPrice ?? null} />} />
          <Stat
            label="Market price"
            value={
              <>
                <Money copper={current?.marketPrice ?? null} /> {stats.change24h !== null && <Change value={stats.change24h} />}
              </>
            }
            sub={`Average of the cheapest 25%${stats.change24h !== null ? ', change in 24 hours' : ''}`}
          />
          <Stat label="Listed" value={current ? current.quantity.toLocaleString('en-US') : '–'} sub={current ? `In ${current.auctions} auctions` : ''} />
          <Stat label="7-day average" value={<Money copper={stats.avg7d} />} />
          <Stat
            label="30-day range"
            value={
              <>
                <Money copper={stats.low30d} /> – <Money copper={stats.high30d} />
              </>
            }
          />
        </dl>

        <section className="history">
        <div className="toolbar">
          <h2>Price history</h2>
          <div className="segmented" role="group" aria-label="Time range">
            {(Object.keys(RANGES) as Range[]).map((r) => (
              <button key={r} aria-pressed={r === range} onClick={() => setParams(r === '7d' ? {} : { range: r }, { replace: true })}>
                {r}
              </button>
            ))}
          </div>
        </div>
        {history.isPending && <Loading tall />}
        <ErrorBox error={history.error} />
        {history.data && history.data.length < 2 && <Empty>Not enough history yet. Check back after a few more updates.</Empty>}
        {history.data && history.data.length >= 2 && (
          <>
            <PriceChart points={history.data} maxGap={MAX_GAP[range]} />
            <button className="link-button small" onClick={() => setShowTable((s) => !s)} aria-expanded={showTable}>
              {showTable ? 'Hide table' : 'Show as table'}
            </button>
            {showTable && (
              <div className="table-wrap history-table">
                <table>
                  <caption className="visually-hidden">Price history</caption>
                  <thead>
                    <tr>
                      <th scope="col">Time</th>
                      <th scope="col" className="num">
                        Lowest
                      </th>
                      <th scope="col" className="num">
                        Market
                      </th>
                      <th scope="col" className="num">
                        Listed
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...history.data].reverse().map((p) => (
                      <tr key={p.t}>
                        <td>{formatDateTime(p.t)}</td>
                        <td className="num">{formatGold(p.min)}</td>
                        <td className="num">{formatGold(p.market)}</td>
                        <td className="num">{p.quantity.toLocaleString('en-US')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      </div>

      <div className="item-more">
        <section>
          <h2>Best time to buy</h2>
          {hours.isPending ? <Loading tall /> : <BuyTimes hours={hours.data ?? []} />}
          <ErrorBox error={hours.error} />
        </section>
        <AlertForm itemId={id} itemName={info.name} currentPrice={current?.minPrice ?? null} />
      </div>
    </div>
  );
}

function Stat({ label, value, sub, className = '' }: { label: string; value: React.ReactNode; sub?: string; className?: string }) {
  return (
    <div className={`stat ${className}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
      {sub && <dd className="muted small">{sub}</dd>}
    </div>
  );
}

function WatchButton({ itemId, watched }: { itemId: number; watched: boolean }) {
  const { data: me } = useMe();
  const toggle = useToggleWatch(itemId);
  if (!me) {
    return (
      <Link className="button" to={`/sign-in?next=/items/${itemId}`}>
        Watch
      </Link>
    );
  }
  return (
    <button className={`button ${watched ? 'primary' : ''}`} aria-pressed={watched} onClick={() => toggle.mutate(!watched)} disabled={toggle.isPending}>
      {watched ? 'Watching' : 'Watch'}
    </button>
  );
}

function AlertForm({ itemId, itemName, currentPrice }: { itemId: number; itemName: string; currentPrice: number | null }) {
  const { data: me } = useMe();
  const create = useCreateAlert();
  const [direction, setDirection] = useState<'BELOW' | 'ABOVE'>('BELOW');
  const [price, setPrice] = useState(currentPrice ? formatGold(Math.round(currentPrice * 0.9)) : '');
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const copper = parseGold(price);
    if (!copper) return setError('Enter a price like 12g 50s, or a number of gold.');
    setError(null);
    create.mutate({ itemId, direction, price: copper });
  }

  return (
    <section id="alert">
      <h2>Price alert</h2>
      {!me ? (
        <p className="muted">
          <Link to={`/sign-in?next=/items/${itemId}`}>Sign in</Link> to get notified when {itemName} gets cheaper or more expensive.
        </p>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          <p className="muted small">You get a notification when the lowest price crosses your line. Prices update a few times a day.</p>
          <div className="alert-row">
            <label>
              <span className="visually-hidden">Direction</span>
              <select value={direction} onChange={(e) => setDirection(e.target.value as 'BELOW' | 'ABOVE')}>
                <option value="BELOW">Drops below</option>
                <option value="ABOVE">Rises above</option>
              </select>
            </label>
            <label className="grow">
              <span className="visually-hidden">Price</span>
              <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. 12g 50s" aria-invalid={Boolean(error)} />
            </label>
            <button className="button primary" disabled={create.isPending}>
              {create.isPending ? 'Saving…' : 'Create alert'}
            </button>
          </div>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <ErrorBox error={create.error} />
          {create.isSuccess && (
            <p className="success" role="status">
              Alert saved. <Link to="/alerts">See all alerts</Link>
            </p>
          )}
        </form>
      )}
    </section>
  );
}
