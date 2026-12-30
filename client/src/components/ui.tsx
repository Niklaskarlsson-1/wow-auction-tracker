import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatGold, splitCopper, type ItemSummary } from '@ah/shared';
import { ApiError } from '../lib/api.ts';

/** With tall it keeps room for the content, so the page doesn't jump when it arrives. */
export function Loading({ label = 'Loading…', tall }: { label?: string; tall?: boolean }) {
  return (
    <div className={`loading${tall ? ' tall' : ''}`} role="status">
      {label}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p className="error-box" role="alert">
      {error instanceof Error ? error.message : 'Something went wrong.'}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

/** A price as gold, silver and copper coins. The full value is readable by screen readers. */
export function Money({ copper, className = '' }: { copper: number | null; className?: string }) {
  if (copper === null) return <span className={`money muted ${className}`}>–</span>;
  const { sign, gold, silver, copper: c } = splitCopper(copper);
  const showCopper = !gold;
  return (
    <span className={`money ${className}`}>
      <span className="visually-hidden">{formatGold(copper)}</span>
      <span aria-hidden>
        {sign < 0 && '−'}
        {gold > 0 && (
          <span className="coin gold">
            {gold.toLocaleString('en-US')}
            <i />
          </span>
        )}
        {(silver > 0 || gold > 0) && (
          <span className="coin silver">
            {gold > 0 ? String(silver).padStart(2, '0') : silver}
            <i />
          </span>
        )}
        {showCopper && (
          <span className="coin copper">
            {silver > 0 ? String(c).padStart(2, '0') : c}
            <i />
          </span>
        )}
      </span>
    </span>
  );
}

/** The item's icon from Blizzard, or a lettered tile for demo items. */
export function ItemIcon({ item, size = 32 }: { item: ItemSummary; size?: number }) {
  return item.icon ? (
    <img className={`item-icon q-${item.quality.toLowerCase()}`} src={item.icon} alt="" width={size} height={size} loading="lazy" />
  ) : (
    <span className={`item-icon placeholder q-${item.quality.toLowerCase()}`} style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden>
      {item.name.charAt(0)}
    </span>
  );
}

/** Item name in its quality colour, as players know it from the game, linking to the item page. */
export function ItemLink({ item, withIcon = true }: { item: ItemSummary; withIcon?: boolean }) {
  return (
    <Link to={`/items/${item.id}`} className="item-link">
      {withIcon && <ItemIcon item={item} size={28} />}
      <span className={`item-name q-${item.quality.toLowerCase()}`}>{item.name}</span>
    </Link>
  );
}

/** Price change with an arrow and sign, so direction never depends on colour alone. */
export function Change({ value }: { value: number | null }) {
  if (value === null) return <span className="change muted">–</span>;
  const dir = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
  return (
    <span className={`change ${dir}`}>
      <span aria-hidden>{dir === 'up' ? '▲' : dir === 'down' ? '▼' : ''}</span>
      {value > 0 ? '+' : ''}
      {value.toFixed(1)}%
    </span>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: ReactNode;
}

export function Field({ label, error, hint, ...input }: FieldProps) {
  const id = useId();
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-note` : undefined} {...input} />
      {(error || hint) && (
        <span id={`${id}-note`} className={error ? 'field-error' : 'field-hint'}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
}

export function fieldError(name: string, local: Record<string, string>, serverError: unknown) {
  return local[name] ?? (serverError instanceof ApiError ? serverError.fields[name] : undefined);
}
