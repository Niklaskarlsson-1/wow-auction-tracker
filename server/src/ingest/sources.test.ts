import { describe, expect, it, vi } from 'vitest';
import { BlizzardSource, mapLimit } from './blizzard.ts';
import { DEMO_ITEMS, DemoSource, demoPrice } from './demo.ts';
import { aggregate } from './aggregate.ts';

function fakeFetch(routes: Record<string, () => Response>) {
  return vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(String(input));
    const key = Object.keys(routes).find((k) => url.href.startsWith(k));
    if (!key) return new Response('not found', { status: 404 });
    return routes[key]();
  });
}

const tokenResponse = () => Response.json({ access_token: 'app-token', expires_in: 86_400 });

describe('BlizzardSource', () => {
  it('fetches commodities with an app token and reads when the data was made', async () => {
    const fetch = fakeFetch({
      'https://oauth.battle.net/token': tokenResponse,
      'https://eu.api.blizzard.com/data/wow/auctions/commodities': () =>
        new Response(JSON.stringify({ auctions: [{ id: 1, item: { id: 42 }, quantity: 5, unit_price: 1234, time_left: 'LONG' }] }), {
          headers: { 'last-modified': 'Mon, 30 Nov 2026 12:03:00 GMT' },
        }),
    });
    const source = new BlizzardSource({ clientId: 'id', clientSecret: 'secret', fetch });

    const snap = await source.fetchCommodities();

    expect(snap.takenAt.toISOString()).toBe('2026-11-30T12:03:00.000Z');
    expect(snap.auctions).toEqual([{ itemId: 42, quantity: 5, unitPrice: 1234 }]);
    const [, apiCall] = fetch.mock.calls;
    expect(String(apiCall[0])).toContain('namespace=dynamic-eu');
    expect((apiCall[1] as RequestInit).headers).toEqual({ Authorization: 'Bearer app-token' });
  });

  it('reuses the app token instead of asking for a new one every time', async () => {
    const fetch = fakeFetch({
      'https://oauth.battle.net/token': tokenResponse,
      'https://eu.api.blizzard.com/data/wow/item/': () => Response.json({ id: 7, name: 'Thing', quality: { type: 'RARE' } }),
      'https://eu.api.blizzard.com/data/wow/media/item/': () => Response.json({ assets: [] }),
    });
    const source = new BlizzardSource({ clientId: 'id', clientSecret: 'secret', fetch });
    await source.fetchItem(7);
    await source.fetchItem(7);

    expect(fetch.mock.calls.filter(([url]) => String(url).includes('/token'))).toHaveLength(1);
  });

  it('reads item names, quality and the icon', async () => {
    const fetch = fakeFetch({
      'https://oauth.battle.net/token': tokenResponse,
      'https://eu.api.blizzard.com/data/wow/item/': () =>
        Response.json({ id: 7, name: 'Thing', quality: { type: 'EPIC' }, item_class: { name: 'Gem' } }),
      'https://eu.api.blizzard.com/data/wow/media/item/': () =>
        Response.json({ assets: [{ key: 'icon', value: 'https://render.worldofwarcraft.com/eu/icons/56/thing.jpg' }] }),
    });
    const item = await new BlizzardSource({ clientId: 'id', clientSecret: 'secret', fetch }).fetchItem(7);
    expect(item).toEqual({ id: 7, name: 'Thing', quality: 'EPIC', itemClass: 'Gem', icon: 'https://render.worldofwarcraft.com/eu/icons/56/thing.jpg' });
  });

  it('waits and retries when rate limited', async () => {
    let calls = 0;
    const fetch = fakeFetch({
      'https://oauth.battle.net/token': tokenResponse,
      'https://eu.api.blizzard.com/data/wow/item/': () =>
        ++calls < 3 ? new Response('slow down', { status: 429 }) : Response.json({ id: 7, name: 'Thing', quality: { type: 'RARE' } }),
      'https://eu.api.blizzard.com/data/wow/media/item/': () => Response.json({ assets: [] }),
    });
    const item = await new BlizzardSource({ clientId: 'id', clientSecret: 'secret', fetch, backoffMs: 1 }).fetchItem(7);
    expect(item?.name).toBe('Thing');
    expect(calls).toBe(3);
  });

  it('gives up after the last retry', async () => {
    const fetch = fakeFetch({
      'https://oauth.battle.net/token': tokenResponse,
      'https://eu.api.blizzard.com/data/wow/item/': () => new Response('slow down', { status: 429 }),
    });
    const source = new BlizzardSource({ clientId: 'id', clientSecret: 'secret', fetch, backoffMs: 1, maxRetries: 2 });
    await expect(source.fetchItem(7)).rejects.toThrow('429');
  });

  it('returns null for items that do not exist', async () => {
    const fetch = fakeFetch({ 'https://oauth.battle.net/token': tokenResponse });
    expect(await new BlizzardSource({ clientId: 'id', clientSecret: 'secret', fetch }).fetchItem(1)).toBeNull();
  });
});

describe('DemoSource', () => {
  it('produces the same market for the same hour', () => {
    const source = new DemoSource();
    const a = source.snapshotAt(new Date('2026-11-30T12:10:00Z'));
    const b = source.snapshotAt(new Date('2026-11-30T12:50:00Z'));
    expect(a).toEqual(b);
    expect(a.takenAt.toISOString()).toBe('2026-11-30T12:00:00.000Z');
  });

  it('lists every demo item with the modelled minimum price', () => {
    const at = new Date('2026-11-30T12:00:00Z');
    const result = aggregate(new DemoSource().snapshotAt(at).auctions);
    expect(result.size).toBe(DEMO_ITEMS.length);
    expect(result.get(DEMO_ITEMS[0].id)?.minPrice).toBe(demoPrice(DEMO_ITEMS[0], at));
  });

  it('is cheaper at night than in the evening on average', () => {
    const avg = (hour: number) =>
      DEMO_ITEMS.reduce((sum, item) => {
        let s = 0;
        for (let day = 0; day < 14; day++) s += demoPrice(item, new Date(Date.UTC(2026, 10, 2 + day, hour)));
        return sum + s / item.basePrice;
      }, 0);
    expect(avg(4)).toBeLessThan(avg(19));
  });
});

describe('mapLimit', () => {
  it('keeps the order of results and never runs more than the limit at once', async () => {
    let running = 0;
    let peak = 0;
    const results = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return n * 10;
    });
    expect(results).toEqual([10, 20, 30, 40, 50, 60]);
    expect(peak).toBe(2);
  });
});
