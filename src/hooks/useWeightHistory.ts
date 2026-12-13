import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, captureSession, isSessionCurrent } from '../api';
import type { WeightEntry, WeightInput } from '../types';

function sortEntries(entries: WeightEntry[]): WeightEntry[] {
  return [...entries].sort((a, b) => b.local_date.localeCompare(a.local_date));
}

// Each Weights sheet owns a snapshot for the session that opened it.
export function useWeightHistory(
  refreshVersion: number,
  onRefreshError: () => void,
  onWriteComplete: () => void,
) {
  const [entries, setEntries] = useState<WeightEntry[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retryVersion, setRetryVersion] = useState(0);
  const [session] = useState(captureSession);
  const mounted = useRef(true);
  const refreshError = useRef(onRefreshError);
  refreshError.current = onRefreshError;

  const hasLoaded = useRef(false);
  const previousRefreshVersion = useRef(refreshVersion);
  // Only the latest request may update the list. A write also needs to know
  // whether a read actually updated the list while that write was in flight.
  const readGeneration = useRef(0);
  const pendingRead = useRef<number | null>(null);
  const appliedReadVersion = useRef(0);

  useLayoutEffect(() => () => {
    mounted.current = false;
    readGeneration.current++;
    pendingRead.current = null;
  }, []);

  const loadWeights = useCallback(async (isRefresh: boolean): Promise<void> => {
    const generation = ++readGeneration.current;
    pendingRead.current = generation;
    const reportRefreshError = refreshError.current;
    setLoadError(false);
    try {
      const list = await api<WeightEntry[]>('/weights', { session });
      if (mounted.current && generation === readGeneration.current) {
        appliedReadVersion.current++;
        hasLoaded.current = true;
        setEntries(sortEntries(list));
      }
    } catch {
      if (mounted.current && isSessionCurrent(session) && generation === readGeneration.current) {
        if (!hasLoaded.current) setLoadError(true);
        if (isRefresh) reportRefreshError();
      }
    } finally {
      if (pendingRead.current === generation) pendingRead.current = null;
    }
  }, [session]);

  useEffect(() => {
    const isRefresh = hasLoaded.current || previousRefreshVersion.current !== refreshVersion;
    previousRefreshVersion.current = refreshVersion;
    void loadWeights(isRefresh);
  }, [retryVersion, refreshVersion, loadWeights]);

  const retry = () => setRetryVersion((version) => version + 1);

  const finishMutation = async (
    readVersion: number,
    updateEntries: (current: WeightEntry[]) => WeightEntry[],
  ): Promise<void> => {
    if (!mounted.current || !isSessionCurrent(session)) return;
    const hadPendingRead = pendingRead.current !== null;
    const newerReadApplied = readVersion !== appliedReadVersion.current;

    // Fence older reads immediately. A completed refresh can be newer than
    // this write's delayed response, so keep it and reconcile after commit.
    readGeneration.current++;
    pendingRead.current = null;
    if (!newerReadApplied) setEntries((current) => updateEntries(current ?? []));
    hasLoaded.current = true;
    if (hadPendingRead || newerReadApplied) await loadWeights(true);

    // Even when reconciliation failed, the write succeeded.
    if (mounted.current && isSessionCurrent(session)) onWriteComplete();
  };

  const save = async (input: WeightInput, existingId: number | null): Promise<void> => {
    const collision = entries?.some(
      (entry) => entry.local_date === input.local_date && entry.id !== existingId,
    );
    if (collision) throw new ApiError('weight_exists', 409);

    const readVersion = appliedReadVersion.current;
    const saved = await api<WeightEntry>(
      existingId === null ? '/weights' : `/weights/${existingId}`,
      {
        method: existingId === null ? 'POST' : 'PUT',
        body: input,
        session,
      },
    );
    await finishMutation(readVersion, (current) => {
      const remaining = current.filter((entry) => entry.id !== saved.id);
      return sortEntries([...remaining, saved]);
    });
  };

  const remove = async (entry: WeightEntry): Promise<void> => {
    const readVersion = appliedReadVersion.current;
    await api<{ ok: true }>(`/weights/${entry.id}`, { method: 'DELETE', session });
    await finishMutation(readVersion, (current) => current.filter((item) => item.id !== entry.id));
  };

  return { entries, loadError, retry, save, remove };
}
