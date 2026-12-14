import type { EntryGroupRef, EntryWithMacros, Macros, Product } from '../types';
import { computeMacros, sumEntryMacros } from '../macros';

export type EntryCache = {
  entriesByDate: Record<string, EntryWithMacros[]>;
  weekTotals: Record<string, Macros>;
  loadedDates: Set<string>;
};

export function insertEntry(entries: readonly EntryWithMacros[], created: EntryWithMacros): EntryWithMacros[] {
  if (entries.some(entry => entry.id === created.id)) return [...entries];
  return [...entries, created].sort((a, b) => a.id - b.id);
}

// Only id and name belong on the child, even when the API also returns
// the group date. Both the demo and the account tracker keep a flat list.
export function groupEntries(
  entries: readonly EntryWithMacros[], entryIds: readonly number[], { id, name }: EntryGroupRef,
): EntryWithMacros[] {
  const members = new Set(entryIds);
  const group = { id, name };
  return entries.map(entry => members.has(entry.id) ? { ...entry, group } : entry);
}

export function changeGroup(
  entries: readonly EntryWithMacros[], id: number, name: string | null,
): EntryWithMacros[] {
  const group = name === null ? null : { id, name };
  return entries.map(entry => entry.group?.id === id ? { ...entry, group } : entry);
}

export function removeEntry(
  entries: readonly EntryWithMacros[],
  id: number,
  dissolvedGroupId: number | null,
): EntryWithMacros[] {
  const retained = entries.filter(entry => entry.id !== id);
  return dissolvedGroupId === null ? retained : changeGroup(retained, dissolvedGroupId, null);
}

// Derivation eligibility comes from the calling mutation's loaded-date snapshot.
// Keep it explicit so a day loaded during a request does not change that policy.
export function updateCachedDay(
  cache: EntryCache,
  date: string,
  update: (entries: ReadonlyArray<EntryWithMacros>) => EntryWithMacros[],
  deriveTotals = false,
): EntryCache {
  const entries = update(cache.entriesByDate[date] ?? []);
  return {
    ...cache,
    entriesByDate: { ...cache.entriesByDate, [date]: entries },
    weekTotals: deriveTotals
      ? { ...cache.weekTotals, [date]: sumEntryMacros(entries) }
      : cache.weekTotals,
  };
}

function projectCachedDays(
  cache: EntryCache,
  totalDates: ReadonlySet<string>,
  project: (date: string, entries: EntryWithMacros[]) => EntryWithMacros[],
): EntryCache {
  const entriesByDate = { ...cache.entriesByDate };
  const weekTotals = { ...cache.weekTotals };
  let changed = false;
  for (const [date, entries] of Object.entries(cache.entriesByDate)) {
    const next = project(date, entries);
    if (next === entries) continue;
    changed = true;
    entriesByDate[date] = next;
    // A partial cache must never replace a server's complete day total.
    if (cache.loadedDates.has(date) && totalDates.has(date)) weekTotals[date] = sumEntryMacros(next);
  }
  return changed ? { ...cache, entriesByDate, weekTotals } : cache;
}

// Apply only after the product write commits. A read accepted during the write
// may be newer than its response, so those day snapshots retain their data.
export function updateCachedProduct(
  cache: EntryCache,
  product: Product,
  protectedDates: ReadonlySet<string>,
  totalDates: ReadonlySet<string>,
): EntryCache {
  return projectCachedDays(cache, totalDates, (date, entries) => {
    if (protectedDates.has(date) || !entries.some((entry) => entry.product.id === product.id)) return entries;
    return entries.map((entry) => entry.product.id === product.id
      ? { ...entry, product, macros: computeMacros(product, entry.amount) }
      : entry);
  });
}

export function removeCachedProduct(
  cache: EntryCache,
  productId: number,
  totalDates: ReadonlySet<string>,
): EntryCache {
  return projectCachedDays(cache, totalDates, (date, entries) => {
    const retained = entries.filter((entry) => entry.product.id !== productId);
    let changed = retained.length !== entries.length;
    if (!cache.loadedDates.has(date)) return changed ? retained : entries;

    // The server also dissolves underfilled groups. Count members only in a
    // complete current snapshot, preserving survivors from concurrent reads.
    const counts = new Map<number, number>();
    for (const entry of retained) {
      if (entry.group !== null) counts.set(entry.group.id, (counts.get(entry.group.id) ?? 0) + 1);
    }
    const ungrouped = retained.map((entry) => {
      if (entry.group === null || (counts.get(entry.group.id) ?? 0) >= 2) return entry;
      changed = true;
      return { ...entry, group: null };
    });
    return changed ? ungrouped : entries;
  });
}
