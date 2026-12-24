import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PricePoint } from '@ah/shared';
import { mockApi, renderApp, row } from '../test/utils.tsx';
import { Heatmap, niceTicks, PriceChart, timeTicks, toLocalCells } from './charts.tsx';
import { ItemPicker } from './ItemPicker.tsx';
import { MarketTable } from './MarketTable.tsx';
import { Change, Money } from './ui.tsx';

describe('Money', () => {
  it('shows coins and gives screen readers the full price', () => {
    render(<Money copper={1_234_567} />);
    const money = screen.getByText('123g 45s').parentElement!;
    // Above one gold, copper is left out: 123 gold and 45 silver.
    expect(money.querySelector('[aria-hidden]')).toHaveTextContent('12345');
  });

  it('shows a dash when there is no price', () => {
    render(<Money copper={null} />);
    expect(screen.getByText('–')).toBeInTheDocument();
  });
});

describe('Change', () => {
  it('shows direction with an arrow and a sign, not colour alone', () => {
    const { rerender } = render(<Change value={12.5} />);
    expect(screen.getByText('▲')).toBeInTheDocument();
    expect(screen.getByText(/\+12\.5%/)).toBeInTheDocument();
    rerender(<Change value={-3} />);
    expect(screen.getByText('▼')).toBeInTheDocument();
    expect(screen.getByText(/-3\.0%/)).toBeInTheDocument();
  });
});

describe('chart helpers', () => {
  it('picks clean axis steps', () => {
    expect(niceTicks(1_030_000, 1_950_000)).toEqual([1_200_000, 1_400_000, 1_600_000, 1_800_000]);
    expect(niceTicks(0, 100)).toEqual([0, 20, 40, 60, 80, 100]);
  });

  it('puts time ticks on round hours for a day and on midnights for a week', () => {
    const start = new Date(2026, 10, 30, 1, 30).getTime();
    const day = timeTicks(start, start + 24 * 3_600_000);
    expect(day.unit).toBe('hour');
    expect(day.ticks.map((t) => new Date(t).getHours())).toEqual([6, 12, 18, 0]);

    const week = timeTicks(start, start + 7 * 24 * 3_600_000);
    expect(week.unit).toBe('day');
    expect(week.ticks.every((t) => new Date(t).getHours() === 0)).toBe(true);
  });

  it('moves heatmap cells from UTC into local time and wraps around the week', () => {
    expect(toLocalCells([{ weekday: 7, hour: 23, avgMin: 5 }], 60)).toEqual([{ weekday: 1, hour: 0, avgMin: 5 }]);
    expect(toLocalCells([{ weekday: 1, hour: 0, avgMin: 5 }], -120)).toEqual([{ weekday: 7, hour: 22, avgMin: 5 }]);
  });
});

describe('PriceChart', () => {
  const points: PricePoint[] = Array.from({ length: 6 }, (_, i) => ({
    t: new Date(Date.UTC(2026, 10, 30, i)).toISOString(),
    min: 10_000 + i * 1_000,
    market: 12_000 + i * 1_000,
    quantity: 100 + i,
  }));

  it('describes the latest values for screen readers', () => {
    render(<PriceChart points={points} />);
    expect(screen.getByRole('img')).toHaveAccessibleName(/Latest lowest price 1g 50s, market price 1g 70s/);
  });

  it('shows exact values for a point when moving through it with the keyboard', () => {
    render(<PriceChart points={points} />);
    const chart = screen.getByRole('img');
    fireEvent.keyDown(chart, { key: 'Home' });
    expect(screen.getByRole('status')).toHaveTextContent('100 listed');
    fireEvent.keyDown(chart, { key: 'ArrowRight' });
    expect(screen.getByRole('status')).toHaveTextContent('101 listed');
    fireEvent.keyDown(chart, { key: 'Escape' });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('Heatmap', () => {
  it('names the cheapest time and labels every cell', () => {
    const cells = [
      { weekday: 2, hour: 4, avgMin: 9_000 },
      { weekday: 5, hour: 19, avgMin: 15_000 },
    ];
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(0);
    render(<Heatmap cells={cells} />);

    expect(screen.getByText('Tue 04:00')).toBeInTheDocument();
    expect(screen.getByRole('gridcell', { name: 'Fri 19:00: 1g 50s' })).toBeInTheDocument();
    expect(screen.getAllByRole('gridcell')).toHaveLength(7 * 24);
  });
});

describe('MarketTable', () => {
  it('lists items and sorts by a column', async () => {
    const onSort = vi.fn();
    renderApp(<MarketTable caption="Items" rows={[row(), row({ id: 2, name: 'Silk Cloth', change24h: null })]} sort="value" onSort={onSort} />);

    expect(screen.getByRole('link', { name: /Copper Ore/ })).toHaveAttribute('href', '/items/1');
    expect(screen.getAllByRole('row')).toHaveLength(3);
    await userEvent.click(screen.getByRole('button', { name: /24h/ }));
    expect(onSort).toHaveBeenCalledWith('change');
  });
});

describe('ItemPicker', () => {
  it('searches as you type and picks with the keyboard', async () => {
    mockApi({ 'GET /market/items': () => ({ rows: [row(), row({ id: 2, name: 'Copper Bar' })], total: 2 }) });
    const onPick = vi.fn();
    renderApp(<ItemPicker label="Item" onPick={onPick} />);

    await userEvent.type(screen.getByRole('combobox', { name: 'Item' }), 'cop');
    expect(await screen.findByRole('option', { name: /Copper Bar/ })).toBeInTheDocument();
    await userEvent.keyboard('{ArrowDown}{Enter}');

    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
  });
});
