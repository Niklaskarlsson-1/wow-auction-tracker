import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { formatGold } from '@ah/shared';
import { ItemPicker } from '../components/ItemPicker.tsx';
import { MarketTable } from '../components/MarketTable.tsx';
import { RequireUser, SignInPanel } from '../components/SignIn.tsx';
import { Empty, ErrorBox, ItemLink, Loading, Money } from '../components/ui.tsx';
import { timeAgo } from '../lib/format.ts';
import { useAlerts, useDeleteAlert, useMe, useUpdateAlert, useWatchlist } from '../lib/queries.ts';
import { useTitle } from '../lib/useTitle.ts';

export function SignInPage() {
  useTitle('Sign in');
  const { data: me } = useMe();
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/';
  if (me) return <Navigate to={next.startsWith('/') && !next.startsWith('//') ? next : '/'} replace />;
  return (
    <div className="page narrow">
      <SignInPanel reason="Keep a watchlist, set price alerts and save crafting recipes." />
    </div>
  );
}

export function WatchlistPage() {
  useTitle('Watchlist');
  return (
    <RequireUser reason="Sign in to keep a watchlist of the items you care about.">
      <Watchlist />
    </RequireUser>
  );
}

function Watchlist() {
  const { data, isPending, error } = useWatchlist();
  return (
    <div className="page wide">
      <h1>Watchlist</h1>
      {isPending && <Loading />}
      <ErrorBox error={error} />
      {data?.length === 0 && (
        <Empty>
          Nothing here yet. Open an item from the <Link to="/">market</Link> and press Watch.
        </Empty>
      )}
      {data && data.length > 0 && (
        <MarketTable caption="Your watchlist" rows={data} />
      )}
    </div>
  );
}

export function AlertsPage() {
  useTitle('Price alerts');
  return (
    <RequireUser reason="Sign in to get notified when prices cross a line you choose.">
      <Alerts />
    </RequireUser>
  );
}

function Alerts() {
  const { data, isPending, error } = useAlerts();
  const update = useUpdateAlert();
  const remove = useDeleteAlert();
  const navigate = useNavigate();

  return (
    <div className="page">
      <div className="toolbar">
        <h1>Price alerts</h1>
        <div className="toolbar-picker">
          <ItemPicker label="New alert for" placeholder="Find an item…" onPick={(item) => navigate(`/items/${item.id}#alert`)} hideLabel />
        </div>
      </div>
      <p className="muted">Alerts are checked whenever new prices arrive, a few times a day. Each one fires once when the price crosses the line.</p>
      {isPending && <Loading />}
      <ErrorBox error={error ?? update.error ?? remove.error} />
      {data?.length === 0 && <Empty>No alerts yet. Search for an item above and set a price.</Empty>}
      <ul className="alert-list">
        {data?.map((a) => {
          const met = a.currentPrice !== null && (a.direction === 'BELOW' ? a.currentPrice <= a.price : a.currentPrice >= a.price);
          return (
            <li key={a.id} className={`alert-item${a.active ? '' : ' paused'}`}>
              <ItemLink item={a.item} />
              <span className="alert-rule">
                {a.direction === 'BELOW' ? 'Below' : 'Above'} <Money copper={a.price} />
              </span>
              <span className="alert-now">
                Now <Money copper={a.currentPrice} />
                {met && a.active && <span className="badge good">Condition met</span>}
              </span>
              <span className="muted small">{a.lastTriggeredAt ? `Fired ${timeAgo(a.lastTriggeredAt)}` : 'Not fired yet'}</span>
              <span className="row">
                <button className="button small" onClick={() => update.mutate({ id: a.id, active: !a.active })} aria-label={`${a.active ? 'Pause' : 'Resume'} alert for ${a.item.name}`}>
                  {a.active ? 'Pause' : 'Resume'}
                </button>
                <button
                  className="button small danger-text"
                  onClick={() => remove.mutate(a.id)}
                  aria-label={`Delete alert for ${a.item.name} ${a.direction === 'BELOW' ? 'below' : 'above'} ${formatGold(a.price)}`}
                >
                  Delete
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function NotFoundPage() {
  useTitle('Page not found');
  return (
    <div className="page narrow">
      <h1>Page not found</h1>
      <p className="muted">The address may be mistyped, or the page has moved.</p>
      <Link className="button primary" to="/">
        Back to the market
      </Link>
    </div>
  );
}
