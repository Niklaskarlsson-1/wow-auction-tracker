import type { CommoditySnapshot, ItemInfo, MarketSource } from './types.ts';

type Fetch = typeof fetch;

export const OAUTH_BASE = 'https://oauth.battle.net';

interface BlizzardOptions {
  clientId: string;
  clientSecret: string;
  region?: string;
  fetch?: Fetch;
  /** Item names come back in this language. Blizzard does not offer Swedish. */
  locale?: string;
  /** How many times to retry a rate-limited request, and the first back-off delay. */
  maxRetries?: number;
  backoffMs?: number;
}

/**
 * Talks to Blizzard's Game Data API with an app token (client credentials).
 * The token lasts about a day and is reused until it is close to expiring.
 */
export class BlizzardSource implements MarketSource {
  readonly name = 'blizzard' as const;
  readonly region: string;
  private fetch: Fetch;
  private token: { value: string; expiresAt: number } | null = null;

  constructor(private opts: BlizzardOptions) {
    this.region = opts.region ?? 'eu';
    this.fetch = opts.fetch ?? fetch;
  }

  private get apiBase() {
    return `https://${this.region}.api.blizzard.com`;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const res = await this.fetch(`${OAUTH_BASE}/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.opts.clientId}:${this.opts.clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (!res.ok) throw new Error(`Blizzard token request failed: ${res.status}`);
    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
    return data.access_token;
  }

  /**
   * GET with retries when Blizzard says "too many requests" (429): waits as long as
   * the Retry-After header asks, or backs off 0.5 s, 1 s, 2 s, 4 s.
   */
  private async get(path: string, namespace: 'dynamic' | 'static'): Promise<Response> {
    const url = new URL(path, this.apiBase);
    url.searchParams.set('namespace', `${namespace}-${this.region}`);
    if (namespace === 'static') url.searchParams.set('locale', this.opts.locale ?? 'en_GB');
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetch(url, { headers: { Authorization: `Bearer ${await this.accessToken()}` } });
      if (res.status !== 429 || attempt >= (this.opts.maxRetries ?? 4)) return res;
      const retryAfter = Number(res.headers.get('retry-after'));
      const wait = retryAfter > 0 ? retryAfter * 1000 : (this.opts.backoffMs ?? 500) * 2 ** attempt;
      await new Promise((r) => setTimeout(r, wait));
    }
  }

  async fetchCommodities(): Promise<CommoditySnapshot> {
    const res = await this.get('/data/wow/auctions/commodities', 'dynamic');
    if (!res.ok) throw new Error(`Commodity request failed: ${res.status}`);
    const data = (await res.json()) as { auctions: { item: { id: number }; quantity: number; unit_price: number }[] };
    const lastModified = res.headers.get('last-modified');
    return {
      takenAt: lastModified ? new Date(lastModified) : new Date(),
      auctions: data.auctions.map((a) => ({ itemId: a.item.id, quantity: a.quantity, unitPrice: a.unit_price })),
    };
  }

  async fetchItem(id: number): Promise<ItemInfo | null> {
    const res = await this.get(`/data/wow/item/${id}`, 'static');
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Item ${id} request failed: ${res.status}`);
    const item = (await res.json()) as { id: number; name: string; quality: { type: string }; item_class?: { name: string } };

    let icon: string | null = null;
    const media = await this.get(`/data/wow/media/item/${id}`, 'static');
    if (media.ok) {
      const body = (await media.json()) as { assets?: { key: string; value: string }[] };
      icon = body.assets?.find((a) => a.key === 'icon')?.value ?? null;
    }
    return { id: item.id, name: item.name, quality: item.quality.type, icon, itemClass: item.item_class?.name ?? '' };
  }
}

/** Runs async work for many inputs with a limit on how many run at once, to respect API rate limits. */
export async function mapLimit<T, R>(inputs: T[], limit: number, fn: (input: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(inputs.length);
  let next = 0;
  const worker = async () => {
    while (next < inputs.length) {
      const i = next++;
      results[i] = await fn(inputs[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, inputs.length) }, worker));
  return results;
}
