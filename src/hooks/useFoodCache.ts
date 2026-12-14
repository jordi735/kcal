import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, isSessionCurrent, type SessionScope } from '../api';
import { addDays, getMonday, toLocalDateString } from '../dates';
import type { EntryWithMacros, Macros, Product } from '../types';
import { removeCachedProduct, updateCachedDay, updateCachedProduct, type EntryCache } from './entryCache';

export type FoodView = { selectedDate: string; today: string; weekStart: Date };

export type DayLoad =
  | { status: 'loading' | 'ready' }
  | { status: 'failed'; retry: () => void };

type PendingRead = { invalidated: boolean };

// Superseded requests stop silently. A write that invalidates a request still
// needed by the view makes it retry, even if the invalidated response failed.
async function readLatest<T>(
  pending: Map<string, PendingRead>,
  key: string,
  read: () => Promise<T>,
  apply: (data: T) => void,
): Promise<void> {
  const request: PendingRead = { invalidated: false };
  pending.set(key, request);
  try {
    for (;;) {
      request.invalidated = false;
      let data: T;
      try {
        data = await read();
      } catch (err) {
        if (pending.get(key) !== request) return;
        if (request.invalidated) continue;
        throw err;
      }
      if (pending.get(key) !== request) return;
      if (request.invalidated) continue;
      apply(data);
      return;
    }
  } finally {
    if (pending.get(key) === request) pending.delete(key);
  }
}

type ProductChange = { kind: 'edit'; product: Product } | { kind: 'delete'; id: number };

function watchReads(requests: Promise<void>[], onError: () => void) {
  let cancelled = false;
  for (const request of requests) {
    void request.catch(() => {
      if (!cancelled) onError();
    });
  }
  return () => { cancelled = true; };
}

export function useFoodCache(
  session: SessionScope,
  { selectedDate, today, weekStart }: FoodView,
  refreshVersion: number,
  onRefreshError: () => void,
) {
  const [cache, setCache] = useState<EntryCache>(() => ({
    entriesByDate: {}, weekTotals: {}, loadedDates: new Set(),
  }));
  const pendingDays = useRef(new Map<string, PendingRead>());
  const pendingWeeks = useRef(new Map<string, PendingRead>());
  const knownWeeks = useRef(new Set<string>());
  const appliedReadVersion = useRef(0);
  const lastDayRead = useRef(new Map<string, number>());
  const refreshError = useRef(onRefreshError);
  refreshError.current = onRefreshError;

  // Moving to a different day needn't reload the strip. A goal-only refresh
  // changes neither set of keys. The strip previews both neighboring weeks.
  const days = useMemo(() => selectedDate === today ? [today] : [selectedDate, today], [selectedDate, today]);
  const weeks = useMemo(() => [weekStart, addDays(weekStart, -7), addDays(weekStart, 7)]
    .map(toLocalDateString), [weekStart]);
  const activeView = useRef({ selectedDate, days, weeks });
  activeView.current = { selectedDate, days, weeks };

  const [failedDate, setFailedDate] = useState<string>();
  const loadDay = useCallback((date: string) => {
    setFailedDate(current => current === date ? undefined : current);
    return readLatest(
      pendingDays.current,
      date,
      () => api<EntryWithMacros[]>(`/entries?date=${encodeURIComponent(date)}`, { session }),
      (entries) => {
        appliedReadVersion.current++;
        lastDayRead.current.set(date, appliedReadVersion.current);
        setCache(previous => ({
          ...updateCachedDay(previous, date, () => entries),
          loadedDates: previous.loadedDates.has(date)
            ? previous.loadedDates
            : new Set(previous.loadedDates).add(date),
        }));
      },
    ).catch(error => {
      // Only a current read can reject. A parallel read for today must not
      // overwrite the selected day's failure or offer a retry for another day.
      if (date === activeView.current.selectedDate && isSessionCurrent(session)) setFailedDate(date);
      throw error;
    });
  }, [session]);

  const loadWeek = useCallback((start: string) => {
    knownWeeks.current.add(start);
    return readLatest(
      pendingWeeks.current,
      start,
      () => api<Record<string, Macros>>(`/entries/week?start=${encodeURIComponent(start)}`, { session }),
      (totals) => {
        appliedReadVersion.current++;
        setCache(previous => ({ ...previous, weekTotals: { ...previous.weekTotals, ...totals } }));
      },
    );
  }, [session]);

  useEffect(() => watchReads(days.map(loadDay), onRefreshError),
    [days, loadDay, refreshVersion, onRefreshError]);
  useEffect(() => watchReads(weeks.map(loadWeek), onRefreshError),
    [weeks, loadWeek, refreshVersion, onRefreshError]);

  async function refreshAfterCommit(dates: string[], starts: string[]) {
    const results = await Promise.allSettled([...dates.map(loadDay), ...starts.map(loadWeek)]);
    // The write already committed. A failed refresh must never invite a retry
    // of that write or hold up subsequent queued mutations.
    if (results.some(result => result.status === 'rejected') && isSessionCurrent(session)) {
      refreshError.current();
    }
  }

  async function applyDayChange(
    readVersion: number,
    date: string,
    change: 'nutrition' | 'metadata',
    update: (entries: readonly EntryWithMacros[]) => EntryWithMacros[],
  ) {
    const pending = pendingDays.current.get(date);
    if (pending) pending.invalidated = true;
    const weekStarts: string[] = [];
    if (change === 'nutrition') {
      // The strip always requests Monday starts. A change affects at most
      // one of those weeks, regardless of how much history has been visited.
      const monday = toLocalDateString(getMonday(new Date(`${date}T12:00:00`)));
      const week = pendingWeeks.current.get(monday);
      if (week) week.invalidated = true;
      if (knownWeeks.current.has(monday)) weekStarts.push(monday);
    }

    if (readVersion !== appliedReadVersion.current) {
      await refreshAfterCommit([date], weekStarts);
      return;
    }
    // Eligibility belongs to the render that queued the mutation. A later
    // day load must not retroactively enable local total derivation.
    const deriveTotals = change === 'nutrition' && cache.loadedDates.has(date);
    setCache(previous => updateCachedDay(previous, date, update, deriveTotals));
  }

  async function applyProductChange(readVersion: number, change: ProductChange) {
    // A product can affect any day. Retire old reads without restarting them
    // for every off-screen date. Keep more recent snapshots as cached fallback.
    pendingDays.current.clear();
    pendingWeeks.current.clear();
    const totalDates = readVersion === appliedReadVersion.current ? cache.loadedDates : new Set<string>();
    if (change.kind === 'edit') {
      const protectedDates = new Set<string>();
      for (const [date, version] of lastDayRead.current) {
        if (version > readVersion) protectedDates.add(date);
      }
      setCache(previous => updateCachedProduct(previous, change.product, protectedDates, totalDates));
    } else {
      setCache(previous => removeCachedProduct(previous, change.id, totalDates));
    }

    // Read the latest view at commit. Further navigation owns its own reads.
    const view = activeView.current;
    await refreshAfterCommit(view.days, view.weeks);
  }

  // Once a complete snapshot has loaded it remains usable across refresh
  // failures. Local writes alone do not prove we have the full day's log.
  const dayLoad: DayLoad = cache.loadedDates.has(selectedDate)
    ? { status: 'ready' }
    : failedDate === selectedDate
      ? { status: 'failed', retry: () => { void loadDay(selectedDate).catch(onRefreshError); } }
      : { status: 'loading' };

  return { cache, dayLoad, getReadVersion: () => appliedReadVersion.current, applyDayChange, applyProductChange };
}
