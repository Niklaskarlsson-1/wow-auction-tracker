import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Alert,
  AlertInput,
  HeatCell,
  ItemDetails,
  MarketOverview,
  MarketPage,
  MarketRow,
  Notification,
  PricePoint,
  Range,
  Recipe,
  RecipeInput,
  User,
} from '@ah/shared';
import { api, query } from './api.ts';

// --- Account ------------------------------------------------------------------

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<User | null>('/auth/me'), staleTime: 5 * 60_000 });
export const useAuthConfig = () =>
  useQuery({ queryKey: ['auth-config'], queryFn: () => api<{ battlenet: boolean }>('/auth/config'), staleTime: Infinity });

/** Data that belongs to the signed-in user and must not survive a change of account. */
const USER_KEYS = [['watchlist'], ['alerts'], ['recipes'], ['notifications'], ['item']];

export function useGuestSignIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<User>('/auth/guest', { method: 'POST' }),
    onSuccess: (user) => {
      // Update "me" in place (pages watching it re-render), then refetch per-user data.
      qc.setQueryData(['me'], user);
      for (const queryKey of USER_KEYS) qc.invalidateQueries({ queryKey });
    },
  });
}

export function useSignOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      qc.setQueryData(['me'], null);
      for (const queryKey of USER_KEYS) qc.removeQueries({ queryKey });
    },
  });
}

// --- Market -------------------------------------------------------------------

// Prices change at most once an hour, so there is no need to refetch more often than every few minutes.
const MARKET_STALE = 5 * 60_000;

export const useOverview = () =>
  useQuery({ queryKey: ['market', 'overview'], queryFn: () => api<MarketOverview>('/market/overview'), staleTime: MARKET_STALE });

export function useMarket(params: { q?: string; sort: string; limit: number; offset: number }) {
  return useQuery({
    queryKey: ['market', 'items', params],
    queryFn: () => api<MarketPage>(`/market/items${query(params)}`),
    staleTime: MARKET_STALE,
    placeholderData: keepPreviousData,
  });
}

export function useItemSearch(q: string) {
  return useQuery({
    queryKey: ['market', 'search', q],
    queryFn: () => api<MarketPage>(`/market/items${query({ q, limit: 8, sort: 'value' })}`),
    enabled: q.trim().length >= 2,
    staleTime: MARKET_STALE,
  });
}

export const useItem = (id: number) =>
  useQuery({ queryKey: ['item', id], queryFn: () => api<ItemDetails>(`/items/${id}`), staleTime: MARKET_STALE });

export const useHistory = (id: number, range: Range) =>
  useQuery({
    queryKey: ['item', id, 'history', range],
    queryFn: () => api<PricePoint[]>(`/items/${id}/history${query({ range })}`),
    staleTime: MARKET_STALE,
    placeholderData: keepPreviousData,
  });

export const useHeatmap = (id: number) =>
  useQuery({ queryKey: ['item', id, 'heatmap'], queryFn: () => api<HeatCell[]>(`/items/${id}/heatmap`), staleTime: MARKET_STALE });

// --- Watchlist, alerts, notifications ------------------------------------------

export const useWatchlist = (enabled = true) =>
  useQuery({ queryKey: ['watchlist'], queryFn: () => api<MarketRow[]>('/watchlist'), enabled });

export function useToggleWatch(itemId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (watch: boolean) => api<void>(`/watchlist/${itemId}`, { method: watch ? 'PUT' : 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['watchlist'] });
      qc.invalidateQueries({ queryKey: ['item', itemId] });
    },
  });
}

export const useAlerts = () => useQuery({ queryKey: ['alerts'], queryFn: () => api<Alert[]>('/alerts') });

export function useCreateAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AlertInput) => api<Alert>('/alerts', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }),
  });
}

export function useUpdateAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => api<Alert>(`/alerts/${id}`, { method: 'PATCH', body: { active } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }),
  });
}

export function useDeleteAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/alerts/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }),
  });
}

export const useNotifications = (enabled: boolean) =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<Notification[]>('/notifications'),
    enabled,
    refetchInterval: 5 * 60_000,
  });

export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/notifications/read', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

// --- Recipes --------------------------------------------------------------------

export const useRecipes = () => useQuery({ queryKey: ['recipes'], queryFn: () => api<Recipe[]>('/recipes') });

export function useSaveRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: RecipeInput }) =>
      id ? api<Recipe>(`/recipes/${id}`, { method: 'PUT', body: input }) : api<Recipe>('/recipes', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recipes'] }),
  });
}

export function useDeleteRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/recipes/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recipes'] }),
  });
}
