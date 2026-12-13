// One account-owned queue orders mutations across products, entries and groups.
import { useState } from 'preact/hooks';
import type {
  EntryGroup, EntryUpdate, EntryWithMacros, NewEntryBody, NewProductBody, Product, UpdateProductBody,
} from '../types';
import { api, type SessionScope } from '../api';
import { createMutationQueue } from '../mutationQueue';
import { useFoodCache, type FoodView } from './useFoodCache';
import { insertEntry, removeEntry } from './entryCache';

export function useFoodData(
  session: SessionScope,
  view: FoodView,
  refreshVersion: number,
  onRefreshError: () => void,
) {
  const [queue] = useState(() => createMutationQueue(session));
  const { cache, getReadVersion, applyDayChange, applyProductChange } =
    useFoodCache(session, view, refreshVersion, onRefreshError);

  const createProduct = (body: NewProductBody) => queue(() =>
    api<Product>('/products', { method: 'POST', body, session }),
  );

  const adoptProduct = (sourceId: number) => queue(() =>
    api<Product>(`/products/adopt/${sourceId}`, { method: 'POST', session }),
  );

  const updateProduct = (id: number, body: UpdateProductBody) => queue(async () => {
    const version = getReadVersion();
    const product = await api<Product>(`/products/${id}`, { method: 'PUT', body, session });
    await applyProductChange(version, { kind: 'edit', product });
    return product;
  });

  const deleteProduct = (id: number) => queue(async () => {
    const version = getReadVersion();
    await api(`/products/${id}`, { method: 'DELETE', session });
    await applyProductChange(version, { kind: 'delete', id });
  });

  const add = (body: NewEntryBody) => queue(async () => {
    const version = getReadVersion();
    const created = await api<EntryWithMacros>('/entries', { method: 'POST', body, session });
    await applyDayChange(version, created.local_date, 'nutrition', list => insertEntry(list, created));
    return created;
  });

  const update = (id: number, patch: EntryUpdate) => queue(async () => {
    const version = getReadVersion();
    const updated = await api<EntryWithMacros>(`/entries/${id}`, { method: 'PATCH', body: patch, session });
    const nutritionChanged = patch.amount !== undefined || patch.product_id !== undefined;
    await applyDayChange(version, updated.local_date, nutritionChanged ? 'nutrition' : 'metadata',
      list => list.map(entry => entry.id === updated.id ? updated : entry));
    return updated;
  });

  const remove = (id: number, date: string) => queue(async () => {
    const version = getReadVersion();
    const result = await api<{ ok: true; dissolved_group_id: number | null }>(
      `/entries/${id}`, { method: 'DELETE', session },
    );
    await applyDayChange(version, date, 'nutrition',
      list => removeEntry(list, id, result.dissolved_group_id));
  });

  const createGroup = (body: { name: string; entry_ids: number[] }) => queue(async () => {
    const version = getReadVersion();
    const group = await api<EntryGroup>('/entries/groups', { method: 'POST', body, session });
    const ids = new Set(body.entry_ids);
    const membership = { id: group.id, name: group.name };
    await applyDayChange(version, group.local_date, 'metadata',
      list => list.map(entry => ids.has(entry.id) ? { ...entry, group: membership } : entry));
  });

  const renameGroup = (id: number, name: string) => queue(async () => {
    const version = getReadVersion();
    const group = await api<EntryGroup>(`/entries/groups/${id}`, { method: 'PATCH', body: { name }, session });
    const membership = { id: group.id, name: group.name };
    await applyDayChange(version, group.local_date, 'metadata',
      list => list.map(entry => entry.group?.id === id ? { ...entry, group: membership } : entry));
  });

  const toggleGroupTagged = (id: number, tagged: boolean) => queue(async () => {
    const version = getReadVersion();
    const updated = await api<EntryWithMacros[]>(`/entries/groups/${id}/tagged`, {
      method: 'PATCH', body: { tagged }, session,
    });
    const first = updated[0];
    if (first === undefined) return;
    const byId = new Map(updated.map(entry => [entry.id, entry]));
    await applyDayChange(version, first.local_date, 'metadata',
      list => list.map(entry => byId.get(entry.id) ?? entry));
  });

  const ungroup = (group: EntryGroup) => queue(async () => {
    const version = getReadVersion();
    await api(`/entries/groups/${group.id}`, { method: 'DELETE', session });
    await applyDayChange(version, group.local_date, 'metadata',
      list => list.map(entry => entry.group?.id === group.id ? { ...entry, group: null } : entry));
  });

  return {
    ...cache,
    createProduct, adoptProduct, updateProduct, deleteProduct,
    add, update, remove, createGroup, renameGroup, toggleGroupTagged, ungroup,
  };
}
