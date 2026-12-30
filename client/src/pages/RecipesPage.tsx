import { useState, type FormEvent } from 'react';
import { fieldErrors, MARKET_RULES, recipeSchema, type ItemSummary, type Recipe } from '@ah/shared';
import { ItemPicker } from '../components/ItemPicker.tsx';
import { RequireUser } from '../components/SignIn.tsx';
import { Empty, ErrorBox, ItemIcon, ItemLink, Loading, Money, fieldError } from '../components/ui.tsx';
import { useDeleteRecipe, useRecipes, useSaveRecipe } from '../lib/queries.ts';
import { useTitle } from '../lib/useTitle.ts';

export function RecipesPage() {
  useTitle('Crafting calculator');
  return (
    <RequireUser reason="Sign in to save crafting recipes and see what they earn at today's prices.">
      <Recipes />
    </RequireUser>
  );
}

function Recipes() {
  const { data, isPending, error } = useRecipes();
  const [editing, setEditing] = useState<Recipe | 'new' | null>(null);

  return (
    <div className="page">
      <div className="toolbar">
        <h1>Crafting calculator</h1>
        <button className="button primary" onClick={() => setEditing('new')} disabled={editing !== null}>
          New recipe
        </button>
      </div>
      <p className="muted">
        Cost uses the cheapest listing for each reagent. Revenue is what you get after the auction house's {MARKET_RULES.auctionHouseCut * 100}%
        cut when selling at the lowest price.
      </p>
      {isPending && <Loading />}
      <ErrorBox error={error} />
      {editing && <RecipeEditor recipe={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}
      {data?.length === 0 && !editing && <Empty>No recipes yet. Add one to see if crafting it is worth it.</Empty>}
      <div className="stack">
        {data?.filter((r) => editing === 'new' || r.id !== (editing as Recipe | null)?.id).map((r) => <RecipeCard key={r.id} recipe={r} onEdit={() => setEditing(r)} />)}
      </div>
    </div>
  );
}

function RecipeCard({ recipe, onEdit }: { recipe: Recipe; onEdit: () => void }) {
  const remove = useDeleteRecipe();
  const margin = recipe.profit !== null && recipe.cost ? Math.round((recipe.profit / recipe.cost) * 100) : null;
  const verdict = recipe.profit === null ? 'unknown' : recipe.profit > 0 ? 'good' : 'bad';

  return (
    <article className="recipe">
      <header className="recipe-head">
        <div>
          <h2>{recipe.name}</h2>
          <p className="muted small">
            Makes {recipe.outputQuantity} × <ItemLink item={recipe.output} withIcon={false} />
          </p>
        </div>
        <div className={`profit ${verdict}`}>
          <span className="profit-label">{verdict === 'bad' ? 'Loss' : verdict === 'good' ? 'Profit' : 'Profit'}</span>
          <Money copper={recipe.profit} className="profit-value" />
          {margin !== null && <span className="small">{margin > 0 ? '+' : ''}{margin}% on cost</span>}
        </div>
      </header>
      <table className="reagents">
        <caption className="visually-hidden">Reagents for {recipe.name}</caption>
        <thead>
          <tr>
            <th scope="col">Reagent</th>
            <th scope="col" className="num">
              Each
            </th>
            <th scope="col" className="num">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {recipe.reagents.map((r) => (
            <tr key={r.item.id}>
              <td>
                {r.quantity} × <ItemLink item={r.item} />
              </td>
              <td className="num">
                <Money copper={r.unitPrice} />
              </td>
              <td className="num">
                <Money copper={r.unitPrice === null ? null : r.unitPrice * r.quantity} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2}>
              Cost
            </th>
            <td className="num">
              <Money copper={recipe.cost} />
            </td>
          </tr>
          <tr>
            <th scope="row" colSpan={2}>
              Revenue ({recipe.outputQuantity} × <Money copper={recipe.outputPrice} />, after cut)
            </th>
            <td className="num">
              <Money copper={recipe.revenue} />
            </td>
          </tr>
        </tfoot>
      </table>
      {recipe.profit === null && <p className="muted small">Some items have no listings right now, so the result can't be calculated.</p>}
      <div className="row">
        <button className="button small" onClick={onEdit}>
          Edit
        </button>
        <button className="button small danger-text" onClick={() => remove.mutate(recipe.id)} disabled={remove.isPending}>
          Delete
        </button>
      </div>
      <ErrorBox error={remove.error} />
    </article>
  );
}

interface Line {
  item: ItemSummary;
  quantity: string;
}

function RecipeEditor({ recipe, onDone }: { recipe?: Recipe; onDone: () => void }) {
  const save = useSaveRecipe();
  const [name, setName] = useState(recipe?.name ?? '');
  const [output, setOutput] = useState<ItemSummary | null>(recipe?.output ?? null);
  const [outputQuantity, setOutputQuantity] = useState(String(recipe?.outputQuantity ?? 1));
  const [lines, setLines] = useState<Line[]>(recipe?.reagents.map((r) => ({ item: r.item, quantity: String(r.quantity) })) ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = {
      name,
      outputItemId: output?.id ?? 0,
      outputQuantity,
      reagents: lines.map((l) => ({ itemId: l.item.id, quantity: l.quantity })),
    };
    const result = recipeSchema.safeParse(input);
    setErrors(result.success ? {} : fieldErrors(result.error));
    if (result.success) save.mutate({ id: recipe?.id, input }, { onSuccess: onDone });
  }

  const err = (key: string) => fieldError(key, errors, save.error);

  return (
    <form className="form recipe-editor" onSubmit={submit} noValidate aria-label={recipe ? `Edit ${recipe.name}` : 'New recipe'}>
      <h2>{recipe ? 'Edit recipe' : 'New recipe'}</h2>
      <div className="field">
        <label htmlFor="recipe-name">Name</label>
        <input id="recipe-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Flask batch" aria-invalid={Boolean(err('name'))} />
        {err('name') && <span className="field-error">{err('name')}</span>}
      </div>

      <fieldset>
        <legend>Crafts</legend>
        <div className="line">
          {output ? (
            <span className="chosen">
              <ItemIcon item={output} size={24} />
              <span className={`item-name q-${output.quality.toLowerCase()}`}>{output.name}</span>
              <button type="button" className="link-button small" onClick={() => setOutput(null)}>
                Change
              </button>
            </span>
          ) : (
            <ItemPicker label="Crafted item" hideLabel placeholder="Search for the crafted item…" onPick={setOutput} error={err('outputItemId')} />
          )}
          <label className="qty">
            <span>Quantity</span>
            <input type="number" min={1} value={outputQuantity} onChange={(e) => setOutputQuantity(e.target.value)} aria-invalid={Boolean(err('outputQuantity'))} />
          </label>
        </div>
        {err('outputQuantity') && <span className="field-error">{err('outputQuantity')}</span>}
      </fieldset>

      <fieldset>
        <legend>Reagents</legend>
        {lines.map((l, i) => (
          <div className="line" key={`${l.item.id}-${i}`}>
            <span className="chosen">
              <ItemIcon item={l.item} size={24} />
              <span className={`item-name q-${l.item.quality.toLowerCase()}`}>{l.item.name}</span>
            </span>
            <label className="qty">
              <span>Quantity</span>
              <input
                type="number"
                min={1}
                value={l.quantity}
                onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))}
                aria-label={`Quantity of ${l.item.name}`}
              />
            </label>
            <button type="button" className="icon-button" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label={`Remove ${l.item.name}`}>
              ×
            </button>
          </div>
        ))}
        {lines.length < MARKET_RULES.maxReagentsPerRecipe && (
          <ItemPicker label="Add reagent" hideLabel placeholder="Add a reagent…" onPick={(item) => setLines([...lines, { item, quantity: '1' }])} error={err('reagents')} />
        )}
      </fieldset>

      <ErrorBox error={save.error} />
      <div className="row">
        <button className="button primary" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save recipe'}
        </button>
        <button type="button" className="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
