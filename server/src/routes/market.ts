import { Router } from 'express';
import { z } from 'zod';
import { marketQuerySchema, RANGES } from '@ah/shared';
import { parse } from '../lib/errors.ts';
import type { Ctx } from '../app.ts';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const rangeQuery = z.object({ range: z.enum(Object.keys(RANGES) as [keyof typeof RANGES]).default('7d') });

/** Public market data: no sign-in needed. */
export function marketRoutes({ market }: Ctx) {
  const r = Router();

  r.get('/market/overview', async (_req, res) => {
    res.json(await market.overview());
  });

  r.get('/market/items', async (req, res) => {
    res.json(await market.list(parse(marketQuerySchema, req.query)));
  });

  r.get('/items/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json(await market.item(id, req.user?.id));
  });

  r.get('/items/:id/history', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { range } = parse(rangeQuery, req.query);
    res.json(await market.history(id, range));
  });

  r.get('/items/:id/heatmap', async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json(await market.heatmap(id));
  });

  return r;
}
