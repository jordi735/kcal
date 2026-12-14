import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import { api, clearStoredSession, isSessionCurrent, type SessionScope } from './api';
import type { BarcodeLookupResponse, Product, WeightEntry, WeightInput } from './types';

export type WeightStore = {
  isCurrent: () => boolean;
  list: () => Promise<WeightEntry[]>;
  save: (input: WeightInput, id: number | null) => Promise<WeightEntry>;
  remove: (id: number) => Promise<void>;
};

// Each tracker supplies its own Sheet data. Never default an unbound Sheet
// to the signed-in API.
export type TrackerServices = {
  account: {
    email: string;
    onLogout: () => void;
    adoptProduct: (sourceId: number) => Promise<Product>;
    lookupBarcode: (code: string) => Promise<BarcodeLookupResponse>;
  } | null;
  recentProducts: () => Promise<Product[]>;
  allProducts: () => Promise<Product[]>;
  searchProducts: (query: string, global: boolean) => Promise<Product[]>;
  recentAmounts: (id: number) => Promise<number[]>;
  weights: WeightStore;
};

export const TrackerContext = createContext<TrackerServices | null>(null);

export function useTrackerServices() {
  const services = useContext(TrackerContext);
  if (!services) throw new Error('Missing tracker services');
  return services;
}

// A delayed picker search and an already-open editor both belong to the
// account that mounted the tracker, even before a storage event arrives.
export function accountServices(
  session: SessionScope, email: string, adoptProduct: (sourceId: number) => Promise<Product>,
): TrackerServices {
  return {
    account: {
      email,
      adoptProduct,
      lookupBarcode: code => api(`/products/barcode/${encodeURIComponent(code)}`, { session }),
      onLogout() {
        // Start with this session's bearer, then immediately unmount its caches.
        void api('/auth/logout', { method: 'POST', session }).catch(() => {});
        clearStoredSession(session);
      },
    },
    recentProducts: () => api('/products/recent', { session }),
    allProducts: () => api('/products/all', { session }),
    searchProducts: (query, global) => api(
      `/products/search?q=${encodeURIComponent(query)}${global ? '&global=1' : ''}`, { session },
    ),
    recentAmounts: async id => (await api<{ amounts: number[] }>(
      `/entries/recent-amounts?product_id=${id}`, { session },
    )).amounts,
    weights: {
      isCurrent: () => isSessionCurrent(session),
      list: () => api('/weights', { session }),
      save: (body, id) => api(id === null ? '/weights' : `/weights/${id}`, {
        method: id === null ? 'POST' : 'PUT', body, session,
      }),
      remove: id => api(`/weights/${id}`, { method: 'DELETE', session }),
    },
  };
}
