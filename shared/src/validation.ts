/** Validation shared by the forms and the API. In its own file so that pages without forms don't load zod. */
import { z } from 'zod';
import { MARKET_RULES } from './rules.ts';

const itemId = z.coerce.number({ message: 'Choose an item.' }).int().positive('Choose an item.');

export const alertSchema = z.object({
  itemId,
  direction: z.enum(['BELOW', 'ABOVE']),
  price: z.coerce.number().int('Enter the price in copper.').positive('The price must be above zero.').max(1e13),
});
export type AlertInput = z.input<typeof alertSchema>;

export const recipeSchema = z.object({
  name: z.string().trim().min(2, 'Give the recipe a name.').max(60, 'The name is too long.'),
  outputItemId: itemId,
  outputQuantity: z.coerce.number().int().min(1, 'At least 1.').max(1000),
  reagents: z
    .array(z.object({ itemId, quantity: z.coerce.number().int().min(1, 'At least 1.').max(10_000) }))
    .min(1, 'Add at least one reagent.')
    .max(MARKET_RULES.maxReagentsPerRecipe, `At most ${MARKET_RULES.maxReagentsPerRecipe} reagents.`),
});
export type RecipeInput = z.input<typeof recipeSchema>;

export const marketQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  sort: z.enum(['value', 'price', 'change', 'quantity', 'name']).default('value'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    out[key] ??= issue.message;
  }
  return out;
}
