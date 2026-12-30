import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { ItemDetails, Recipe } from '@ah/shared';
import { guestUser, mockApi, renderApp, row } from '../test/utils.tsx';
import { ItemPage } from './ItemPage.tsx';
import { MarketPage } from './MarketPage.tsx';
import { RecipesPage } from './RecipesPage.tsx';
import { SignInPage } from './UserPages.tsx';

const overview = {
  snapshotAt: new Date(Date.now() - 10 * 60_000).toISOString(),
  source: 'demo',
  itemCount: 2,
  totalQuantity: 10_000,
  gainers: [row({ change24h: 12 })],
  losers: [row({ id: 2, name: 'Silk Cloth', change24h: -8 })],
};

describe('MarketPage', () => {
  it('shows freshness, the biggest movers and the item list', async () => {
    mockApi({ 'GET /market/overview': overview, 'GET /market/items': { rows: [row()], total: 1 } });
    renderApp(<MarketPage />);

    expect(await screen.findByText(/Updated 10 minutes ago/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Up most in 24 hours' })).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Auction house items' })).toBeInTheDocument();
  });

  it('keeps the filter and sort order in the address', async () => {
    const calls = mockApi({ 'GET /market/overview': overview, 'GET /market/items': { rows: [row()], total: 1 } });
    renderApp(<MarketPage />);

    await userEvent.type(await screen.findByRole('searchbox', { name: 'Filter items' }), 'ore');
    await screen.findByText('/?q=ore');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Sort by/ }), 'change');
    await screen.findByText('/?q=ore&sort=change');
    expect(calls.at(-1)?.path).toBe('/market/items');
  });
});

const details: ItemDetails = {
  item: { id: 1, name: 'Copper Ore', quality: 'COMMON', icon: null, itemClass: 'Ore' },
  current: { minPrice: 1_500_000, marketPrice: 1_600_000, quantity: 900, auctions: 12, snapshotAt: new Date().toISOString() },
  stats: { avg7d: 1_400_000, low30d: 1_000_000, high30d: 1_800_000, change24h: 5 },
  watched: false,
};

describe('ItemPage', () => {
  const api = (me: typeof guestUser | null, extra: Record<string, unknown> = {}) =>
    mockApi({
      'GET /auth/me': me,
      'GET /items/1': details,
      'GET /items/1/history': [
        { t: '2026-11-30T10:00:00Z', min: 1_400_000, market: 1_500_000, quantity: 800 },
        { t: '2026-11-30T11:00:00Z', min: 1_500_000, market: 1_600_000, quantity: 900 },
      ],
      'GET /items/1/hours': [{ weekday: 1, hour: 10, avgMin: 1_400_000, count: 1 }],
      ...extra,
    });

  it('shows the price summary and asks guests to sign in for alerts', async () => {
    api(null);
    renderApp(<ItemPage />, { route: '/items/1', path: '/items/:id' });

    expect(await screen.findByRole('heading', { name: 'Copper Ore' })).toBeInTheDocument();
    expect(document.title).toBe('Copper Ore | Auction Ledger');
    expect(screen.getAllByText('150g').length).toBeGreaterThan(0);
    // The 24h change is measured on the market price, so it has to stand next to that price.
    expect(screen.getByText(/5%/).closest('.stat')).toHaveTextContent('Market price');
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in?next=/items/1');
    // A single price is not a pattern yet.
    expect(await screen.findByText('Needs more price history first.')).toBeInTheDocument();
  });

  it('creates an alert from a price written in gold and silver', async () => {
    const calls = api(guestUser, { 'POST /alerts': { id: 'a1' } });
    renderApp(<ItemPage />, { route: '/items/1', path: '/items/:id' });

    const price = await screen.findByPlaceholderText('e.g. 12g 50s');
    await userEvent.clear(price);
    await userEvent.type(price, '120g 50s');
    await userEvent.click(screen.getByRole('button', { name: 'Create alert' }));

    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ itemId: 1, direction: 'BELOW', price: 1_205_000 });
    expect(await screen.findByText(/Alert saved/)).toBeInTheDocument();
  });

  it('refuses a price it cannot read', async () => {
    const calls = api(guestUser);
    renderApp(<ItemPage />, { route: '/items/1', path: '/items/:id' });

    const price = await screen.findByPlaceholderText('e.g. 12g 50s');
    await userEvent.clear(price);
    await userEvent.type(price, 'lots');
    await userEvent.click(screen.getByRole('button', { name: 'Create alert' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a price like 12g 50s');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('switches the time range through the address', async () => {
    api(null);
    renderApp(<ItemPage />, { route: '/items/1', path: '/items/:id' });
    await userEvent.click(await screen.findByRole('button', { name: '30d' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/items/1?range=30d');
  });
});

describe('RecipesPage', () => {
  const recipe: Recipe = {
    id: 'r1',
    name: 'Potion batch',
    output: { id: 3, name: 'Healing Potion', quality: 'UNCOMMON', icon: null, itemClass: 'Potion' },
    outputQuantity: 10,
    outputPrice: 30_000,
    reagents: [{ item: { id: 1, name: 'Copper Ore', quality: 'COMMON', icon: null, itemClass: 'Ore' }, quantity: 2, unitPrice: 10_000 }],
    cost: 20_000,
    revenue: 285_000,
    profit: 265_000,
  };

  it('shows profit with a label, not colour alone', async () => {
    mockApi({ 'GET /auth/me': guestUser, 'GET /recipes': [recipe] });
    renderApp(<RecipesPage />);

    const card = await screen.findByRole('article');
    expect(within(card).getByText('Profit')).toBeInTheDocument();
    expect(within(card).getByText('26g 50s')).toBeInTheDocument();
  });

  it('checks the form before saving', async () => {
    const calls = mockApi({ 'GET /auth/me': guestUser, 'GET /recipes': [] });
    renderApp(<RecipesPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'New recipe' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save recipe' }));

    expect(screen.getByText('Give the recipe a name.')).toBeInTheDocument();
    expect(screen.getByText('Add at least one reagent.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('asks visitors to sign in', async () => {
    mockApi({ 'GET /auth/me': null, 'GET /auth/config': { battlenet: true } });
    renderApp(<RecipesPage />, { route: '/recipes' });
    expect(await screen.findByRole('link', { name: 'Sign in with Battle.net' })).toHaveAttribute('href', '/api/auth/login?next=%2Frecipes');
    expect(screen.getByRole('button', { name: 'Continue as guest' })).toBeInTheDocument();
  });
});

describe('SignInPage', () => {
  it('signs in as a guest and returns to where the visitor was going', async () => {
    mockApi({ 'GET /auth/me': null, 'GET /auth/config': { battlenet: false }, 'POST /auth/guest': guestUser });
    renderApp(<SignInPage />, { route: '/sign-in?next=/alerts', path: '/sign-in' });

    expect(screen.queryByRole('link', { name: /Battle.net/ })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Continue as guest' }));
    await screen.findByText('/alerts');
  });
});
