import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { timeAgo } from '../lib/format.ts';
import { useMarkNotificationsRead, useMe, useNotifications, useOverview, useSignOut } from '../lib/queries.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { ItemPicker } from './ItemPicker.tsx';

export function Layout() {
  const { data: me } = useMe();
  const { data: overview } = useOverview();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Link to="/" className="brand">
            <span className="brand-coin" aria-hidden />
            Auction Ledger
          </Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end>
              Market
            </NavLink>
            <NavLink to="/watchlist">Watchlist</NavLink>
            <NavLink to="/alerts">Alerts</NavLink>
            <NavLink to="/recipes">Recipes</NavLink>
          </nav>
          <div className="header-search">
            <ItemPicker label="Search items" hideLabel placeholder="Search items…" onPick={(item) => navigate(`/items/${item.id}`)} />
          </div>
          <div className="header-user">
            {me ? (
              <>
                <NotificationBell />
                <span className="battletag" title="Signed in">
                  {me.battletag}
                </span>
                <button className="link-button" onClick={() => signOut.mutate(undefined, { onSuccess: () => navigate('/') })}>
                  Sign out
                </button>
              </>
            ) : (
              <NavLink to="/sign-in" className="button small primary">
                Sign in
              </NavLink>
            )}
          </div>
        </div>
      </header>

      {overview?.source === 'demo' && overview.snapshotAt && (
        <div className="demo-banner">
          Demo market: item names and prices are generated. Add Blizzard API keys to track the real EU auction house.
        </div>
      )}

      <main id="main">
        <ErrorBoundary resetKey={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>

      <footer className="site-footer">
        <p>
          {overview?.snapshotAt ? `Prices updated ${timeAgo(overview.snapshotAt)} · ` : ''}
          Auction Ledger is a portfolio project and is not affiliated with Blizzard Entertainment.
        </p>
        <p className="muted small">World of Warcraft and Battle.net are trademarks of Blizzard Entertainment, Inc.</p>
      </footer>
    </div>
  );
}

function NotificationBell() {
  const { data } = useNotifications(true);
  const markRead = useMarkNotificationsRead();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = data?.filter((n) => !n.read).length ?? 0;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) markRead.mutate();
  }

  return (
    <div className="bell" ref={ref}>
      <button className="icon-button" onClick={toggle} aria-expanded={open} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
          <path d="M12 3a6 6 0 0 0-6 6v3.5L4.5 16h15L18 12.5V9a6 6 0 0 0-6-6Zm-2 15a2 2 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
        {unread > 0 && <span className="bell-count">{unread}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <strong>Notifications</strong>
          {!data?.length ? (
            <p className="muted small">No alerts have fired yet. Create one on an item page.</p>
          ) : (
            <ul>
              {data.map((n) => (
                <li key={n.id} className={n.read ? '' : 'unread'}>
                  <Link to={`/items/${n.itemId}`} onClick={() => setOpen(false)}>
                    {n.message}
                  </Link>
                  <span className="muted small">{timeAgo(n.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
