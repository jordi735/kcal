import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import { api, captureSession, isSessionCurrent } from './api';
import type { Product, WeightEntry, WeightInput } from './types';

export type WeightStore = {
  isCurrent: () => boolean;
  list: () => Promise<WeightEntry[]>;
  save: (input: WeightInput, id: number | null) => Promise<WeightEntry>;
  remove: (id: number) => Promise<void>;
};

// Each tracker supplies its own Sheet data. Never default an unbound Sheet
// to the signed-in API.
export type TrackerServices = {
  demo: boolean;
  recentProducts: () => Promise<Product[]>;
  allProducts: () => Promise<Product[]>;
  searchProducts: (query: string, global: boolean) => Promise<Product[]>;
  recentAmounts: (id: number) => Promise<number[]>;
  openWeights: () => WeightStore;
};

export const TrackerContext = createContext<TrackerServices | null>(null);

export function useTrackerServices() {
  const services = useContext(TrackerContext);
  if (!services) throw new Error('Missing tracker services');
  return services;
}

// Picker reads capture the current bearer per request, including the usual
// 401 handling. A weight history binds all reads and writes at Sheet open.
export const accountServices: TrackerServices = {
  demo: false,
  recentProducts: () => api('/products/recent'),
  allProducts: () => api('/products/all'),
  searchProducts: (query, global) => api(
    `/products/search?q=${encodeURIComponent(query)}${global ? '&global=1' : ''}`,
  ),
  recentAmounts: async id => (await api<{ amounts: number[] }>(
    `/entries/recent-amounts?product_id=${id}`,
  )).amounts,
  openWeights() {
    const session = captureSession();
    return {
      isCurrent: () => isSessionCurrent(session),
      list: () => api('/weights', { session }),
      save: (body, id) => api(id === null ? '/weights' : `/weights/${id}`, {
        method: id === null ? 'POST' : 'PUT', body, session,
      }),
      remove: id => api(`/weights/${id}`, { method: 'DELETE', session }),
    };
  },
};
