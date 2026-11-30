import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import {
  alertSchema,
  MARKET_RULES,
  recipeProfit,
  recipeSchema,
  type Alert,
  type MarketRow,
  type Notification,
  type Recipe,
} from '@ah/shared';
import { requireUser } from '../lib/auth.ts';
import { badRequest, conflict, notFound, parse } from '../lib/errors.ts';
import type { Ctx } from '../app.ts';

const itemParam = z.object({ itemId: z.coerce.number().int().positive() });
const idParam = z.object({ id: z.string().min(1) });

type RecipeRow = Prisma.RecipeGetPayload<{ include: { reagents: true } }>;

/** Everything that belongs to a signed-in user. */
export function userRoutes({ prisma, market }: Ctx) {
  const r = Router();
  r.use(requireUser);

  async function requireItems(ids: number[]) {
    const found = await prisma.item.count({ where: { id: { in: [...new Set(ids)] } } });
    if (found !== new Set(ids).size) throw badRequest('One or more items are not tracked.', { itemId: 'Choose an item from the list.' });
  }

  // --- Watchlist --------------------------------------------------------------

  r.get('/watchlist', async (req, res) => {
    const ids = new Set((await prisma.watchedItem.findMany({ where: { userId: req.user!.id } })).map((w) => w.itemId));
    const { rows } = await market.rows();
    res.json(rows.filter((row) => ids.has(row.id)).sort((a, b) => a.name.localeCompare(b.name)) satisfies MarketRow[]);
  });

  r.put('/watchlist/:itemId', async (req, res) => {
    const { itemId } = parse(itemParam, req.params);
    await requireItems([itemId]);
    await prisma.watchedItem.upsert({
      where: { userId_itemId: { userId: req.user!.id, itemId } },
      update: {},
      create: { userId: req.user!.id, itemId },
    });
    res.status(204).end();
  });

  r.delete('/watchlist/:itemId', async (req, res) => {
    const { itemId } = parse(itemParam, req.params);
    await prisma.watchedItem.deleteMany({ where: { userId: req.user!.id, itemId } });
    res.status(204).end();
  });

  // --- Price alerts -----------------------------------------------------------

  async function toAlerts(rows: { id: string; itemId: number; direction: 'BELOW' | 'ABOVE'; price: bigint; active: boolean; lastTriggeredAt: Date | null }[]) {
    const ids = rows.map((a) => a.itemId);
    const [items, prices] = await Promise.all([market.summaries(ids), market.minPrices(ids)]);
    return rows.map(
      (a): Alert => ({
        id: a.id,
        item: items.get(a.itemId)!,
        direction: a.direction,
        price: Number(a.price),
        active: a.active,
        lastTriggeredAt: a.lastTriggeredAt?.toISOString() ?? null,
        currentPrice: prices.get(a.itemId) ?? null,
      })
    );
  }

  r.get('/alerts', async (req, res) => {
    const rows = await prisma.alert.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' } });
    res.json(await toAlerts(rows));
  });

  r.post('/alerts', async (req, res) => {
    const input = parse(alertSchema, req.body);
    await requireItems([input.itemId]);
    if ((await prisma.alert.count({ where: { userId: req.user!.id } })) >= MARKET_RULES.maxAlertsPerUser) {
      throw conflict(`You can have at most ${MARKET_RULES.maxAlertsPerUser} alerts.`);
    }
    const alert = await prisma.alert.create({
      data: { userId: req.user!.id, itemId: input.itemId, direction: input.direction, price: BigInt(input.price) },
    });
    res.status(201).json((await toAlerts([alert]))[0]);
  });

  r.patch('/alerts/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { active } = parse(z.object({ active: z.boolean() }), req.body);
    const { count } = await prisma.alert.updateMany({
      where: { id, userId: req.user!.id },
      // Re-arm when switched back on, so it can fire again on the next crossing.
      data: { active, conditionMet: false },
    });
    if (count === 0) throw notFound('Alert not found.');
    res.json((await toAlerts([await prisma.alert.findUniqueOrThrow({ where: { id } })]))[0]);
  });

  r.delete('/alerts/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { count } = await prisma.alert.deleteMany({ where: { id, userId: req.user!.id } });
    if (count === 0) throw notFound('Alert not found.');
    res.status(204).end();
  });

  // --- Notifications ----------------------------------------------------------

  r.get('/notifications', async (req, res) => {
    const rows = await prisma.notification.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' }, take: 30 });
    res.json(
      rows.map((n): Notification => ({ id: n.id, message: n.message, itemId: n.itemId, createdAt: n.createdAt.toISOString(), read: Boolean(n.readAt) }))
    );
  });

  r.post('/notifications/read', async (req, res) => {
    await prisma.notification.updateMany({ where: { userId: req.user!.id, readAt: null }, data: { readAt: new Date() } });
    res.status(204).end();
  });

  // --- Crafting recipes -------------------------------------------------------

  async function toRecipes(rows: RecipeRow[]): Promise<Recipe[]> {
    const ids = rows.flatMap((r) => [r.outputItemId, ...r.reagents.map((x) => x.itemId)]);
    const [items, prices] = await Promise.all([market.summaries(ids), market.minPrices(ids)]);
    return rows.map((row) => {
      const reagents = [...row.reagents]
        .sort((a, b) => a.position - b.position)
        .map((x) => ({ item: items.get(x.itemId)!, quantity: x.quantity, unitPrice: prices.get(x.itemId) ?? null }));
      const outputPrice = prices.get(row.outputItemId) ?? null;
      return {
        id: row.id,
        name: row.name,
        output: items.get(row.outputItemId)!,
        outputQuantity: row.outputQuantity,
        outputPrice,
        reagents,
        ...recipeProfit(outputPrice, row.outputQuantity, reagents),
      };
    });
  }

  r.get('/recipes', async (req, res) => {
    const rows = await prisma.recipe.findMany({ where: { userId: req.user!.id }, include: { reagents: true }, orderBy: { createdAt: 'asc' } });
    res.json(await toRecipes(rows));
  });

  async function saveRecipe(userId: string, body: unknown, id?: string) {
    const input = parse(recipeSchema, body);
    await requireItems([input.outputItemId, ...input.reagents.map((x) => x.itemId)]);
    const reagents = input.reagents.map((x, position) => ({ itemId: x.itemId, quantity: x.quantity, position }));
    if (id) {
      const existing = await prisma.recipe.findFirst({ where: { id, userId } });
      if (!existing) throw notFound('Recipe not found.');
      return prisma.$transaction(async (tx) => {
        await tx.recipeReagent.deleteMany({ where: { recipeId: id } });
        return tx.recipe.update({
          where: { id },
          data: { name: input.name, outputItemId: input.outputItemId, outputQuantity: input.outputQuantity, reagents: { create: reagents } },
          include: { reagents: true },
        });
      });
    }
    if ((await prisma.recipe.count({ where: { userId } })) >= MARKET_RULES.maxRecipesPerUser) {
      throw conflict(`You can have at most ${MARKET_RULES.maxRecipesPerUser} recipes.`);
    }
    return prisma.recipe.create({
      data: { userId, name: input.name, outputItemId: input.outputItemId, outputQuantity: input.outputQuantity, reagents: { create: reagents } },
      include: { reagents: true },
    });
  }

  r.post('/recipes', async (req, res) => {
    res.status(201).json((await toRecipes([await saveRecipe(req.user!.id, req.body)]))[0]);
  });

  r.put('/recipes/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json((await toRecipes([await saveRecipe(req.user!.id, req.body, id)]))[0]);
  });

  r.delete('/recipes/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { count } = await prisma.recipe.deleteMany({ where: { id, userId: req.user!.id } });
    if (count === 0) throw notFound('Recipe not found.');
    res.status(204).end();
  });

  return r;
}
