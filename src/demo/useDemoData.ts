import { useMemo, useRef, useState } from 'preact/hooks';
import { MAX_PRODUCT_KCAL_PER100, MAX_PRODUCT_MACRO_GRAMS_PER100, RECENT_PRODUCT_LIMIT } from '../../shared/constraints';
import { sameGoals } from '../../shared/goals';
import { foldProductSearchText, productSearchTerms } from '../../shared/normalize';
import { parseProductText } from '../../shared/productText';
import { toLocalDateString } from '../dates';
import {
  changeGroup, groupEntries, removeCachedProduct, removeEntry, updateCachedDay, updateCachedProduct, type EntryCache,
} from '../hooks/entryCache';
import type { TrackerFood } from '../hooks/useFoodData';
import { computeMacros, MACRO_KEYS, sumEntryMacros } from '../macros';
import type { TrackerServices, WeightStore } from '../trackerServices';
import type { EntryWithMacros, Goals, Product, WeightEntry } from '../types';
import { createDemoSeed } from './seed';

function initialCache(entries: EntryWithMacros[]): EntryCache {
  const entriesByDate: EntryCache['entriesByDate'] = {};
  const weekTotals: EntryCache['weekTotals'] = {};
  for (const entry of entries) (entriesByDate[entry.local_date] ??= []).push(entry);
  for (const [date, day] of Object.entries(entriesByDate)) weekTotals[date] = sumEntryMacros(day);
  return { entriesByDate, weekTotals, loadedDates: new Set(Object.keys(entriesByDate)) };
}

function demoWeights(initial: WeightEntry[]): WeightStore {
  let entries = initial;
  let nextId = initial.length + 1;
  return {
    isCurrent: () => true,
    list: async () => entries,
    async save(input, id) {
      const entry = { peed: false, pooped: false, ...input, id: id ?? nextId++ };
      entries = [...entries.filter(item => item.id !== entry.id), entry];
      return entry;
    },
    async remove(id) { entries = entries.filter(entry => entry.id !== id); },
  };
}

function demoServices(products: Product[], cache: EntryCache, weights: WeightStore): TrackerServices {
  const saved = products.filter(product => !product.is_temp).sort((a, b) => {
    const left = foldProductSearchText(a.name);
    const right = foldProductSearchText(b.name);
    return left === right ? a.id - b.id : left < right ? -1 : 1;
  });
  // IDs follow insertion order, including when someone logs on a past date.
  const recent = Object.values(cache.entriesByDate).flat().sort((a, b) => b.id - a.id);
  const unlogged = new Map(saved.map(product => [product.id, product]));
  const logged: Product[] = [];
  for (const entry of recent) {
    const product = unlogged.get(entry.product.id);
    if (!product) continue;
    logged.push(product);
    unlogged.delete(product.id);
  }
  const ranked = [...logged, ...unlogged.values()];
  return {
    account: null,
    weights,
    recentProducts: async () => logged.slice(0, RECENT_PRODUCT_LIMIT),
    allProducts: async () => saved,
    async searchProducts(query) {
      const terms = productSearchTerms(query);
      return ranked.filter(({ name, brand }) => {
        const text = foldProductSearchText(`${name} ${brand ?? ''}`);
        return terms.every(term => text.includes(term));
      }).slice(0, 50);
    },
    recentAmounts: async id => [...new Set(recent.filter(e => e.product.id === id).map(e => e.amount))].slice(0, 5),
  };
}

function normalizeProduct(product: Product): Product {
  const text = parseProductText(product);
  const { per100 } = product;
  if (!text || per100.kcal < 0 || per100.kcal > MAX_PRODUCT_KCAL_PER100
    || MACRO_KEYS.some(key => per100[key] < 0 || per100[key] > MAX_PRODUCT_MACRO_GRAMS_PER100)) {
    throw new Error('Check the product details and nutrition values.');
  }
  return { ...product, ...text };
}

// No session, browser storage or API client. All dates in this small log are
// complete, so edits can reuse the tracker's cache projections immediately.
export function useDemoData(selectedDate: string) {
  const [seed] = useState(() => createDemoSeed(new Date()));
  const [cache, setCache] = useState(() => initialCache(seed.entries));
  const [products, setProducts] = useState(seed.products);
  const [snapshot, setSnapshot] = useState(seed.settings);
  const [weights] = useState(() => demoWeights(seed.weights));
  const services = useMemo(() => demoServices(products, cache, weights), [products, cache, weights]);
  const ids = useRef({ product: seed.products.length, entry: seed.entries.length, group: seed.lastGroupId });
  const day = cache.entriesByDate[selectedDate] ?? [];

  function changeDay(
    change: 'nutrition' | 'metadata',
    update: (entries: readonly EntryWithMacros[]) => EntryWithMacros[],
  ) {
    setCache(current => {
      const next = updateCachedDay(current, selectedDate, update, change === 'nutrition');
      return current.loadedDates.has(selectedDate)
        ? next : { ...next, loadedDates: new Set(current.loadedDates).add(selectedDate) };
    });
  }

  function findProduct(id: number) {
    const product = products.find(p => p.id === id);
    if (!product) throw new Error('Food not found.');
    return product;
  }

  const food: TrackerFood = {
    entriesByDate: cache.entriesByDate, weekTotals: cache.weekTotals, dayLoad: { status: 'ready' },
    async createProduct(body) {
      const product = normalizeProduct({ high_quality_protein: false, ...body, id: ++ids.current.product });
      setProducts(list => [...list, product]);
      return product;
    },
    async updateProduct(id, body) {
      const product = normalizeProduct({ ...findProduct(id), ...body });
      setProducts(list => list.map(p => p.id === id ? product : p));
      setCache(current => updateCachedProduct(current, product, new Set(), current.loadedDates));
      return product;
    },
    async deleteProduct(id) {
      setProducts(list => list.filter(p => p.id !== id));
      setCache(current => removeCachedProduct(current, id, current.loadedDates));
    },
    async add({ product_id, amount, local_date, local_time }) {
      const product = findProduct(product_id);
      const entry = {
        id: ++ids.current.entry, product, amount, local_date, local_time,
        tagged: false, group: null, macros: computeMacros(product, amount),
      };
      changeDay('nutrition', list => [...list, entry]);
      return entry;
    },
    async update(id, { product_id, ...patch }) {
      const prior = day.find(e => e.id === id);
      if (!prior) throw new Error('Entry not found.');
      const product = product_id === undefined ? prior.product : findProduct(product_id);
      const nutrition = product_id !== undefined || patch.amount !== undefined;
      const macros = nutrition ? computeMacros(product, patch.amount ?? prior.amount) : prior.macros;
      const entry = { ...prior, ...patch, product, macros };
      changeDay(nutrition ? 'nutrition' : 'metadata', list => list.map(e => e.id === id ? entry : e));
      return entry;
    },
    async remove(id) {
      changeDay('nutrition', list => {
        const groupId = list.find(e => e.id === id)?.group?.id;
        const dissolve = groupId !== undefined && list.filter(e => e.group?.id === groupId).length <= 2;
        return removeEntry(list, id, dissolve ? groupId : null);
      });
    },
    async createGroup({ name, entry_ids }) {
      const group = { id: ++ids.current.group, name };
      changeDay('metadata', list => groupEntries(list, entry_ids, group));
    },
    async renameGroup(id, name) {
      changeDay('metadata', list => changeGroup(list, id, name));
    },
    async toggleGroupTagged(id, tagged) {
      changeDay('metadata', list => list.map(e => e.group?.id === id ? { ...e, tagged } : e));
    },
    async ungroup({ id }) {
      changeDay('metadata', list => changeGroup(list, id, null));
    },
  };

  async function save(goals: Goals) {
    const today = toLocalDateString(new Date());
    const latest = snapshot.goal_history.at(-1);
    if (latest && today < latest.effective_date) throw new Error('goal_date_before_latest');
    setSnapshot(current => sameGoals(current, goals) ? current : {
      ...goals, mcp_notice_version: null,
      goal_history: [...current.goal_history.filter(row => row.effective_date !== today), { effective_date: today, goals }],
    });
  }

  return { services, food, snapshot, save };
}
