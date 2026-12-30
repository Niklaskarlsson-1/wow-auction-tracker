import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type { ItemSummary } from '@ah/shared';
import { useItemSearch } from '../lib/queries.ts';
import { ItemIcon, Money } from './ui.tsx';

interface Props {
  label: string;
  onPick: (item: ItemSummary) => void;
  placeholder?: string;
  /** Hide the visible label (the header search uses a placeholder instead). */
  hideLabel?: boolean;
  error?: string;
}

/** Search-as-you-type combobox for items, usable with mouse or keyboard. */
export function ItemPicker({ label, onPick, placeholder = 'Search items…', hideLabel, error }: Props) {
  const id = useId();
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 200);
    return () => clearTimeout(t);
  }, [text]);

  const { data, isFetching } = useItemSearch(debounced);
  // Until the search has caught up with the typing, the old results are for another word.
  const upToDate = debounced === text;
  const results = upToDate && text.trim().length >= 2 ? (data?.rows ?? []) : [];
  const show = open && text.trim().length >= 2;

  function choose(item: ItemSummary) {
    onPick(item);
    setText('');
    setOpen(false);
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (!show || results.length === 0) return;
    if (e.key === 'ArrowDown') setActive((a) => (a + 1) % results.length);
    else if (e.key === 'ArrowUp') setActive((a) => (a - 1 + results.length) % results.length);
    else if (e.key === 'Enter') choose(results[active]);
    else if (e.key === 'Escape') setOpen(false);
    else return;
    e.preventDefault();
  }

  return (
    <div className={`picker${error ? ' has-error' : ''}`}>
      <label htmlFor={id} className={hideLabel ? 'visually-hidden' : undefined}>
        {label}
      </label>
      <input
        id={id}
        type="search"
        role="combobox"
        aria-expanded={show}
        aria-controls={`${id}-list`}
        aria-activedescendant={show && results[active] ? `${id}-${results[active].id}` : undefined}
        aria-invalid={Boolean(error)}
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKey}
      />
      {error && <span className="field-error">{error}</span>}
      {show && (
        <ul id={`${id}-list`} role="listbox" className="picker-list">
          {results.map((item, i) => (
            <li
              key={item.id}
              id={`${id}-${item.id}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : ''}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(item)}
              onPointerEnter={() => setActive(i)}
            >
              <ItemIcon item={item} size={24} />
              <span className={`item-name q-${item.quality.toLowerCase()}`}>{item.name}</span>
              <Money copper={item.minPrice} />
            </li>
          ))}
          {results.length === 0 && <li className="picker-empty">{isFetching || !upToDate ? 'Searching…' : 'No items found.'}</li>}
        </ul>
      )}
    </div>
  );
}
