import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ingest } from '../ingest/pipeline.ts';
import { FakeSource, guest, hoursAfter, ingestSeries, listings, makeApp, prisma, resetDb } from '../test/helpers.ts';

beforeEach(resetDb);

/** 25 hours of history: item 1 goes from 1000 to 1200 copper, item 2 from 5000 to 4000. */
async function seedMarket() {
  const series = Array.from({ length: 25 }, (_, h) => ({ 1: 1000 + h * 8, 2: 5000 - h * 40, 3: 300 }));
  series[24] = { 1: 1200, 2: 4000, 3: 300 };
  await ingestSeries(new FakeSource(), series);
}

describe('market', () => {
  it('lists items with the current price, 24h change and a sparkline', async () => {
    await seedMarket();
    const res = await request(makeApp()).get('/api/market/items');

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    const ore = res.body.rows.find((r: { id: number }) => r.id === 1);
    expect(ore).toMatchObject({ name: 'Copper Ore', minPrice: 1200, change24h: 20 });
    expect(ore.sparkline.length).toBeGreaterThan(0);
  });

  it('compares with the snapshot nearest 24 hours ago when fetches come at uneven times', async () => {
    const source = new FakeSource();
    await ingestSeries(source, [{ 1: 500 }], 0);
    await ingestSeries(source, [{ 1: 1000 }], 9);
    await ingestSeries(source, [{ 1: 1100 }], 30);
    const res = await request(makeApp()).get('/api/market/items');
    expect(res.body.rows[0].change24h).toBe(10);
  });

  it('leaves the change empty when there is no snapshot near 24 hours ago', async () => {
    const source = new FakeSource();
    await ingestSeries(source, [{ 1: 500 }], 0);
    await ingestSeries(source, [{ 1: 1100 }], 40);
    const res = await request(makeApp()).get('/api/market/items');
    expect(res.body.rows[0].change24h).toBeNull();
  });

  it('searches and sorts', async () => {
    await seedMarket();
    const app = makeApp();
    const search = await request(app).get('/api/market/items').query({ q: 'silk' });
    expect(search.body.rows.map((r: { name: string }) => r.name)).toEqual(['Silk Cloth']);

    const byChange = await request(app).get('/api/market/items').query({ sort: 'change' });
    expect(byChange.body.rows.map((r: { id: number }) => r.id)).toEqual([1, 3, 2]);
  });

  it('shows the biggest movers', async () => {
    await seedMarket();
    const res = await request(makeApp()).get('/api/market/overview');
    expect(res.body).toMatchObject({ source: 'demo', itemCount: 3 });
    expect(res.body.gainers.map((r: { id: number }) => r.id)).toEqual([1]);
    expect(res.body.losers.map((r: { id: number }) => r.id)).toEqual([2]);
  });

  it('gives no change to an item that was not well traded both then and now', async () => {
    const source = new FakeSource();
    const at = (hour: number, prices: Record<number, number>) =>
      ingest(prisma, source, { snapshot: { takenAt: hoursAfter(hour), auctions: listings(prices) }, trackedLimit: 2 });
    // Item 3 is only listed at an absurd price on the first day, item 4 only on the second.
    await at(0, { 1: 1000, 2: 500, 3: 90_000, 4: 1 });
    await at(24, { 1: 1100, 2: 500, 3: 10, 4: 90_000 });
    const app = makeApp();

    const { body } = await request(app).get('/api/market/items');
    const change = Object.fromEntries(body.rows.map((r: { id: number; change24h: number | null }) => [r.id, r.change24h]));
    expect(change).toEqual({ 1: 10, 3: null, 4: null });
    // Item 4 has the most gold listed, but it is new, so the established item comes first.
    expect(body.rows.map((r: { id: number }) => r.id)).toEqual([1, 4, 3]);

    const overview = await request(app).get('/api/market/overview');
    expect(overview.body.gainers.map((r: { id: number }) => r.id)).toEqual([1]);
    expect(overview.body.losers).toEqual([]);
  });

  it('ends the price history at the current price, also when the item is no longer tracked', async () => {
    const source = new FakeSource();
    await ingest(prisma, source, { snapshot: { takenAt: hoursAfter(0), auctions: listings({ 1: 900, 2: 100 }) }, trackedLimit: 1 });
    await ingest(prisma, source, { snapshot: { takenAt: hoursAfter(30), auctions: listings({ 1: 50, 2: 700 }) }, trackedLimit: 1 });
    const app = makeApp();

    for (const range of ['7d', '30d']) {
      const { body } = await request(app).get('/api/items/1/history').query({ range });
      expect(body.map((p: { min: number }) => p.min)).toEqual([900, 50]);
      expect(body[1].t).toBe(hoursAfter(30).toISOString());
    }
    // The tracked item's stored day already covers the latest price, so nothing is added.
    expect((await request(app).get('/api/items/2/history').query({ range: '30d' })).body).toHaveLength(1);
  });

  it('gives an item page with stats, history and prices per hour', async () => {
    await seedMarket();
    const app = makeApp();

    const item = await request(app).get('/api/items/1');
    expect(item.body.current).toMatchObject({ minPrice: 1200, quantity: 600, auctions: 3 });
    expect(item.body.stats).toMatchObject({ low30d: 1000, high30d: 1200, change24h: 20 });

    const history = await request(app).get('/api/items/1/history').query({ range: '24h' });
    expect(history.body).toHaveLength(24);
    expect(history.body.at(-1)).toMatchObject({ min: 1200 });

    const hours = await request(app).get('/api/items/1/hours');
    // The first and the last snapshot are 24 hours apart, but on different weekdays.
    expect(hours.body[0]).toEqual({ weekday: 1, hour: 12, avgMin: 1000, count: 1 });
  });

  it('validates input and answers 404 for untracked items', async () => {
    const app = makeApp();
    expect((await request(app).get('/api/items/999')).status).toBe(404);
    expect((await request(app).get('/api/items/abc')).status).toBe(400);
    expect((await request(app).get('/api/items/1/history').query({ range: '1y' })).status).toBe(400);
  });
});

describe('sign-in', () => {
  const oauth = { clientId: 'client', clientSecret: 'secret', appUrl: 'https://app.example' };

  it('lets anyone continue as a guest', async () => {
    const app = makeApp();
    const { agent, user } = await guest(app);
    expect(user.battletag).toMatch(/^Guest#\d{4}$/);
    expect((await agent.get('/api/auth/me')).body).toEqual(user);
  });

  it('removes guests whose session has expired, but keeps everyone else', async () => {
    const app = makeApp();
    const [gone, active] = [await guest(app), await guest(app)];
    const old = hoursAfter(-24 * 365);
    await prisma.user.updateMany({ data: { createdAt: old } });
    await prisma.session.updateMany({ where: { userId: gone.user.id }, data: { expiresAt: old } });
    const member = await prisma.user.create({ data: { battlenetId: '42', battletag: 'Real#1', createdAt: old } });

    await guest(app);

    const ids = (await prisma.user.findMany({ select: { id: true } })).map((u) => u.id);
    expect(ids).toHaveLength(3);
    expect(ids).not.toContain(gone.user.id);
    expect(ids).toEqual(expect.arrayContaining([active.user.id, member.id]));
  });

  it('sends the browser to Battle.net with a state that is also stored in a cookie', async () => {
    const res = await request(makeApp({ oauth })).get('/api/auth/login').query({ next: '/items/1' });

    expect(res.status).toBe(302);
    const url = new URL(res.headers.location);
    expect(url.origin + url.pathname).toBe('https://oauth.battle.net/authorize');
    expect(url.searchParams.get('redirect_uri')).toBe('https://app.example/api/auth/callback');
    expect(url.searchParams.get('scope')).toBe('openid');
    const cookie = res.headers['set-cookie'][0];
    expect(decodeURIComponent(cookie)).toContain(url.searchParams.get('state')!);
    expect(cookie).toMatch(/HttpOnly/);
  });

  it('signs in with the BattleTag after Battle.net sends the user back', async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) =>
      String(input).endsWith('/token') ? Response.json({ access_token: 'user-token' }) : Response.json({ sub: '123', battletag: 'Thrall#1234' })
    );
    const app = makeApp({ oauth, fetch });
    const agent = request.agent(app);
    const login = await agent.get('/api/auth/login').query({ next: '/watchlist' });
    const state = new URL(login.headers.location).searchParams.get('state');

    const callback = await agent.get('/api/auth/callback').query({ code: 'one-time-code', state });

    expect(callback.status).toBe(302);
    expect(callback.headers.location).toBe('/watchlist');
    expect((await agent.get('/api/auth/me')).body.battletag).toBe('Thrall#1234');
    const tokenCall = fetch.mock.calls[0][1] as RequestInit;
    expect(String(tokenCall.body)).toContain('code=one-time-code');
  });

  it('refuses a callback whose state does not match (CSRF)', async () => {
    const fetch = vi.fn();
    const app = makeApp({ oauth, fetch });
    const agent = request.agent(app);
    await agent.get('/api/auth/login');

    const res = await agent.get('/api/auth/callback').query({ code: 'x', state: 'forged' });
    expect(res.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('never redirects to another site after sign-in', async () => {
    const res = await request(makeApp({ oauth })).get('/api/auth/login').query({ next: '//evil.example' });
    expect(decodeURIComponent(res.headers['set-cookie'][0])).toContain('"next":"/"');
  });

  it('explains when Battle.net is not configured', async () => {
    const app = makeApp();
    expect((await request(app).get('/api/auth/config')).body).toEqual({ battlenet: false });
    expect((await request(app).get('/api/auth/login')).status).toBe(503);
  });

  it('signs out', async () => {
    const app = makeApp();
    const { agent } = await guest(app);
    await agent.post('/api/auth/logout').send({});
    expect((await agent.get('/api/auth/me')).body).toBeNull();
  });
});

describe('watchlist, alerts and notifications', () => {
  it('requires sign-in', async () => {
    const app = makeApp();
    expect((await request(app).get('/api/watchlist')).status).toBe(401);
    expect((await request(app).post('/api/alerts').send({ itemId: 1, direction: 'BELOW', price: 1 })).status).toBe(401);
  });

  it('adds and removes items on the watchlist', async () => {
    await seedMarket();
    const app = makeApp();
    const { agent } = await guest(app);

    expect((await agent.put('/api/watchlist/2').send({})).status).toBe(204);
    expect((await agent.get('/api/watchlist')).body.map((r: { name: string }) => r.name)).toEqual(['Silk Cloth']);
    expect((await agent.get('/api/items/2')).body.watched).toBe(true);

    await agent.delete('/api/watchlist/2');
    expect((await agent.get('/api/watchlist')).body).toEqual([]);
  });

  it('creates an alert that fires on the next fetch and shows up as a notification', async () => {
    await seedMarket();
    const app = makeApp();
    const { agent } = await guest(app);

    const created = await agent.post('/api/alerts').send({ itemId: 2, direction: 'BELOW', price: 4500 });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ item: { name: 'Silk Cloth' }, price: 4500, currentPrice: 4000, active: true });

    await ingestSeries(new FakeSource(), [{ 1: 1200, 2: 3900, 3: 300 }], 25);

    const notes = await agent.get('/api/notifications');
    expect(notes.body).toHaveLength(1);
    expect(notes.body[0]).toMatchObject({ itemId: 2, read: false });

    await agent.post('/api/notifications/read').send({});
    expect((await agent.get('/api/notifications')).body[0].read).toBe(true);
  });

  it('pauses, resumes and deletes alerts', async () => {
    await seedMarket();
    const app = makeApp();
    const { agent } = await guest(app);
    const { body } = await agent.post('/api/alerts').send({ itemId: 1, direction: 'ABOVE', price: 2000 });

    expect((await agent.patch(`/api/alerts/${body.id}`).send({ active: false })).body.active).toBe(false);
    expect((await agent.delete(`/api/alerts/${body.id}`)).status).toBe(204);
    expect((await agent.get('/api/alerts')).body).toEqual([]);
  });

  it('validates alerts', async () => {
    await seedMarket();
    const { agent } = await guest(makeApp());
    const bad = await agent.post('/api/alerts').send({ itemId: 1, direction: 'SIDEWAYS', price: -5 });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.fields).sort()).toEqual(['direction', 'price']);
    expect((await agent.post('/api/alerts').send({ itemId: 999, direction: 'BELOW', price: 5 })).status).toBe(400);
  });

  it("keeps users' alerts apart", async () => {
    await seedMarket();
    const app = makeApp();
    const alice = await guest(app);
    const bob = await guest(app);
    const { body } = await alice.agent.post('/api/alerts').send({ itemId: 1, direction: 'ABOVE', price: 2000 });

    expect((await bob.agent.get('/api/alerts')).body).toEqual([]);
    expect((await bob.agent.delete(`/api/alerts/${body.id}`)).status).toBe(404);
    expect((await bob.agent.patch(`/api/alerts/${body.id}`).send({ active: false })).status).toBe(404);
  });

  it('requires JSON for requests that change data (CSRF protection)', async () => {
    const { agent } = await guest(makeApp());
    expect((await agent.post('/api/alerts').type('form').send('itemId=1')).status).toBe(415);
  });
});

describe('recipes', () => {
  const recipe = { name: 'Potion batch', outputItemId: 3, outputQuantity: 10, reagents: [{ itemId: 1, quantity: 2 }, { itemId: 2, quantity: 1 }] };

  it('calculates cost, revenue after the 5% cut and profit from the latest prices', async () => {
    await seedMarket();
    const { agent } = await guest(makeApp());

    const res = await agent.post('/api/recipes').send(recipe);

    expect(res.status).toBe(201);
    // Cost: 2 × 1200 + 1 × 4000 = 6400. Revenue: 10 × 300 × 0.95 = 2850.
    expect(res.body).toMatchObject({ outputPrice: 300, cost: 6400, revenue: 2850, profit: -3550 });
    expect(res.body.reagents.map((r: { item: { name: string } }) => r.item.name)).toEqual(['Copper Ore', 'Silk Cloth']);
  });

  it('updates and deletes recipes', async () => {
    await seedMarket();
    const { agent } = await guest(makeApp());
    const { body } = await agent.post('/api/recipes').send(recipe);

    const updated = await agent.put(`/api/recipes/${body.id}`).send({ ...recipe, outputQuantity: 30, reagents: [{ itemId: 1, quantity: 1 }] });
    expect(updated.body).toMatchObject({ outputQuantity: 30, cost: 1200, profit: 8550 - 1200 });

    expect((await agent.delete(`/api/recipes/${body.id}`)).status).toBe(204);
    expect((await agent.get('/api/recipes')).body).toEqual([]);
  });

  it('validates recipes', async () => {
    await seedMarket();
    const { agent } = await guest(makeApp());
    const res = await agent.post('/api/recipes').send({ name: 'x', outputItemId: 3, outputQuantity: 0, reagents: [] });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(['name', 'outputQuantity', 'reagents']);
  });
});
