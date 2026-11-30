import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import type { MarketRow, User } from '@ah/shared';

type Handler = (body: unknown, url: URL) => unknown;

/** Replaces fetch with answers per "METHOD /path". A Response is returned as is; anything else as JSON. */
export function mockApi(handlers: Record<string, Handler | unknown>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = init?.method ?? 'GET';
      const path = url.pathname.replace(/^\/api/, '');
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path, body });
      const handler = handlers[`${method} ${path}`];
      if (handler === undefined) return new Response(JSON.stringify({ error: `No mock for ${method} ${path}` }), { status: 404 });
      const result = typeof handler === 'function' ? (handler as Handler)(body, url) : handler;
      if (result instanceof Response) return result;
      return result === undefined ? new Response(null, { status: 204 }) : new Response(JSON.stringify(result), { status: 200 });
    })
  );
  return calls;
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

export function renderApp(ui: ReactNode, { route = '/', path = '*' }: { route?: string; path?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path={path} element={ui} />
          <Route path="*" element={null} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

export const guestUser: User = { id: 'u1', battletag: 'Guest#1234' };

export function row(overrides: Partial<MarketRow> = {}): MarketRow {
  return {
    id: 1,
    name: 'Copper Ore',
    quality: 'COMMON',
    icon: null,
    itemClass: 'Ore',
    minPrice: 12_345,
    medianPrice: 13_000,
    quantity: 5_000,
    change24h: 4.2,
    sparkline: [100, 120, 110],
    ...overrides,
  };
}
