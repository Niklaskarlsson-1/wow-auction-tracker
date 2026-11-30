import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthConfig, useGuestSignIn, useMe } from '../lib/queries.ts';
import { ErrorBox, Loading } from './ui.tsx';

/** Sign in with Battle.net, or continue as a guest to try the app without a Blizzard account. */
export function SignInPanel({ title = 'Sign in', reason }: { title?: string; reason?: string }) {
  const { data: config } = useAuthConfig();
  const guest = useGuestSignIn();
  const location = useLocation();
  const next = encodeURIComponent(location.pathname + location.search);

  return (
    <section className="card sign-in">
      <h1>{title}</h1>
      {reason && <p className="muted">{reason}</p>}
      {config?.battlenet && (
        // A full page navigation: the browser goes to Battle.net and comes back.
        <a className="button battlenet block" href={`/api/auth/login?next=${next}`}>
          Sign in with Battle.net
        </a>
      )}
      <button className={`button block ${config?.battlenet ? 'ghost' : 'primary'}`} onClick={() => guest.mutate()} disabled={guest.isPending}>
        {guest.isPending ? 'Signing in…' : 'Continue as guest'}
      </button>
      <ErrorBox error={guest.error} />
      <p className="muted small">
        {config?.battlenet
          ? 'Battle.net only shares your BattleTag with us, never your password or email.'
          : 'Guests get their own watchlist, alerts and recipes in this browser.'}
      </p>
    </section>
  );
}

/** Shows the page when signed in, otherwise the sign-in panel in its place. */
export function RequireUser({ children, reason }: { children: ReactNode; reason: string }) {
  const { data: me, isPending } = useMe();
  if (isPending) return <Loading />;
  if (!me) {
    return (
      <div className="page narrow">
        <SignInPanel reason={reason} />
      </div>
    );
  }
  return <>{children}</>;
}
