// App shell — owns top-level state, routes between screens/modals.

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  BarcodeLookupResponse,
  EntryGroup,
  EntryUpdate,
  EntryWithMacros,
  Product,
} from './types';
import { getMonday, toLocalDateString, toLocalTimeString } from './dates';
import { Login } from './screens/Login';
import { OAuthConnect } from './screens/OAuthConnect';
import { Home } from './screens/Home';
import type { ProductDraft } from './modals/NewProductForm';
import type { AmountSelection, EntryEditorDraft } from './modals/AmountPicker';
import { AppModals } from './components/AppModals';
import { SheetOverlay } from './components/SheetOverlay';
import { TransientErrorToast } from './components/TransientErrorToast';
import { useFoodData } from './hooks/useFoodData';
import { useAppRefresh } from './hooks/useAppRefresh';
import { useTransientError } from './hooks/useTransientError';
import { useSessionState, type AuthenticatedSession } from './hooks/useSessionState';
import { useSettings } from './hooks/useSettings';
import { resolveGoals } from '../shared/goals';
import { MAX_ENTRY_GROUP_MEMBERS } from '../shared/constraints';
import { barcodeFillReturnState, isSheetModal, type ModalState } from './modalState';
import { userToGoals } from './session';
import { api, ApiError, clearStoredSession, oauthRequestId, requestLoginCode, verifyLoginCode } from './api';

export function App() {
  const request = oauthRequestId();
  return request === null ? <SessionTracker /> : <OAuthConnect request={request} />;
}

function SessionTracker() {
  const session = useSessionState();
  return session === null
    ? <Login onRequestCode={requestLoginCode} onVerifyCode={async (email, code) => { await verifyLoginCode(email, code); }} />
    : <Tracker key={session.scope.generation} session={session} />;
}

function Tracker({ session }: { session: AuthenticatedSession }) {
  const scope = useRef(session.scope).current;
  const user = session.user;
  const { transientError, errorExiting, reportError } = useTransientError();
  const { refreshVersion, onRefreshError } = useAppRefresh(user.id, reportError);
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const todayKey = toLocalDateString(new Date());
  const selectedKey = toLocalDateString(selectedDate);
  const {
    entriesByDate,
    weekTotals,
    loadedDates,
    load: loadEntries,
    loadWeek,
    createProduct,
    adoptProduct,
    updateProduct,
    deleteProduct,
    add: addEntry,
    update: updateEntry,
    remove: removeEntry,
    createGroup,
    renameGroup,
    toggleGroupTagged,
    ungroup,
  } = useFoodData(scope, onRefreshError, {
    selectedDate: selectedKey, today: todayKey, weekStart: toLocalDateString(weekStart),
  });
  const [modal, setModalState] = useState<ModalState>({ kind: 'none' });
  const [selectionResetVersion, setSelectionResetVersion] = useState(0);
  // Bumped on every modal transition. Async handlers capture this before
  // awaiting and bail if it changed during the await — prevents a slow
  // network response from yanking the user back into a modal they cancelled.
  const flowGenRef = useRef(0);
  const setModal = useCallback((next: ModalState) => {
    flowGenRef.current++;
    setModalState(next);
  }, []);
  const activeSheetCloseRef = useRef<(() => void) | null>(null);
  const registerSheetClose = useCallback((fn: (() => void) | null) => {
    activeSheetCloseRef.current = fn;
  }, []);
  const [sheetExiting, setSheetExiting] = useState(false);
  const notifySheetExit = useCallback(() => {
    // Closing owns navigation from the first animation frame. A committed
    // write may still refresh data, but must not reopen its editor mid-fade.
    flowGenRef.current++;
    setSheetExiting(true);
  }, []);

  const entriesForSelected = entriesByDate[selectedKey] ?? [];
  const selectedLoaded = loadedDates.has(selectedKey);
  const todayEntries = entriesByDate[todayKey] ?? [];
  const addedProductIds = useMemo(
    () => new Set(todayEntries.map((e) => e.product.id)),
    [todayEntries],
  );

  // Reset the shared sheet-exit signal once the sheet is fully gone so the
  // next sheet opens with exiting=false. Deferred until modal.kind flips to
  // 'none' so SheetOverlay can observe exiting=true during its unmount render.
  useEffect(() => {
    if (modal.kind === 'none') setSheetExiting(false);
  }, [modal.kind]);

  // Load entries for the selected day and today whenever either changes. Key
  // user dependency on identity, not the cached object: goal revalidation
  // replaces that object and must not emit a duplicate round of entry reads.
  useEffect(() => {
    let cancelled = false;
    const onError = () => { if (!cancelled) onRefreshError(); };
    void loadEntries(selectedKey).catch(onError);
    if (selectedKey !== todayKey) void loadEntries(todayKey).catch(onError);
    return () => { cancelled = true; };
  }, [user.id, selectedKey, todayKey, loadEntries, refreshVersion, onRefreshError]);

  // Load week totals for the visible week and both neighbors, so the
  // week-strip carousel can show real progress dots on swipe-in weeks. As with
  // day entries, goal-only user-object refreshes do not require another load.
  useEffect(() => {
    const prev = new Date(weekStart);
    prev.setDate(weekStart.getDate() - 7);
    const next = new Date(weekStart);
    next.setDate(weekStart.getDate() + 7);
    let cancelled = false;
    const onError = () => { if (!cancelled) onRefreshError(); };
    void loadWeek(toLocalDateString(weekStart)).catch(onError);
    void loadWeek(toLocalDateString(prev)).catch(onError);
    void loadWeek(toLocalDateString(next)).catch(onError);
    return () => { cancelled = true; };
  }, [user.id, weekStart, loadWeek, refreshVersion, onRefreshError]);

  const { snapshot, loadError: settingsLoadError, retry: retrySettings, save: onSaveGoals, dismissNotice } = useSettings(scope, user, refreshVersion, onRefreshError);
  const goals = snapshot === undefined ? undefined : resolveGoals(snapshot.goal_history, selectedKey);
  const currentGoals = snapshot ?? userToGoals(user);

  const closeModal = () => setModal({ kind: 'none' });

  // Home handlers
  const onAddEntry = () => setModal({ kind: 'add-picker' });

  const onEditEntry = (entry: EntryWithMacros) => {
    setModal({ kind: 'amount-picker', product: entry.product, entry });
  };

  const onDeleteEntries = (list: EntryWithMacros[]) => {
    for (const entry of list) {
      removeEntry(entry.id, entry.local_date).catch((err) => {
        reportError(err instanceof Error ? err.message : "Couldn't remove entry");
      });
    }
  };

  const onMarkTagged = (list: EntryWithMacros[], tagged: boolean) => {
    for (const entry of list) {
      if (entry.tagged === tagged) continue;
      updateEntry(entry.id, { tagged }).catch((err) => {
        reportError(err instanceof Error ? err.message : "Couldn't update entry");
      });
    }
  };

  const onStartCreateGroup = (list: EntryWithMacros[]) => {
    if (list.length > MAX_ENTRY_GROUP_MEMBERS) {
      reportError('Groups can contain at most 1,000 items.');
      return;
    }
    setModal({ kind: 'entry-group-create', entryIds: list.map((entry) => entry.id) });
  };

  const onCreateEntryGroup = async (name: string): Promise<void> => {
    if (modal.kind !== 'entry-group-create') return;
    const entryIds = modal.entryIds;
    if (entryIds.length > MAX_ENTRY_GROUP_MEMBERS) {
      reportError('Groups can contain at most 1,000 items.');
      return;
    }
    const myGen = flowGenRef.current;
    try {
      await createGroup({ name, entry_ids: entryIds });
      setSelectionResetVersion((version) => version + 1);
      if (myGen === flowGenRef.current) setModal({ kind: 'none' });
    } catch (err) {
      if (myGen !== flowGenRef.current) return;
      reportError(err instanceof Error ? err.message : "Couldn't create group");
    }
  };

  const onMarkGroupTagged = (groupId: number, tagged: boolean) => {
    toggleGroupTagged(groupId, tagged).catch((err) => {
      reportError(err instanceof Error ? err.message : "Couldn't update group");
    });
  };

  const onEditEntryGroup = (group: EntryGroup) => {
    setModal({ kind: 'entry-group-edit', group });
  };

  const onRenameEntryGroup = async (name: string): Promise<void> => {
    if (modal.kind !== 'entry-group-edit') return;
    const groupId = modal.group.id;
    const myGen = flowGenRef.current;
    try {
      await renameGroup(groupId, name);
      if (myGen === flowGenRef.current) setModal({ kind: 'none' });
    } catch (err) {
      if (myGen !== flowGenRef.current) return;
      reportError(err instanceof Error ? err.message : "Couldn't rename group");
    }
  };

  const onUngroupEntries = async (): Promise<void> => {
    if (modal.kind !== 'entry-group-edit') return;
    const groupId = modal.group.id;
    const myGen = flowGenRef.current;
    try {
      await ungroup(groupId);
      if (myGen === flowGenRef.current) setModal({ kind: 'none' });
    } catch (err) {
      if (myGen !== flowGenRef.current) return;
      reportError(err instanceof Error ? err.message : "Couldn't ungroup entries");
    }
  };

  // AddPicker handlers
  const onPick = async (product: Product) => {
    const myGen = flowGenRef.current;
    try {
      // Cross-user search results carry is_mine === false. Adopt creates a
      // user-owned copy (idempotent on barcode) so subsequent flows treat it
      // as a normal owned product.
      const owned =
        product.is_mine === false
          ? await adoptProduct(product.id)
          : product;
      if (myGen !== flowGenRef.current) return;
      setModal({ kind: 'amount-picker', product: owned, entry: undefined });
    } catch (err) {
      if (myGen !== flowGenRef.current) return;
      reportError(err instanceof Error ? err.message : "Couldn't add product");
    }
  };
  const onCreateNew = (name: string) => {
    const trimmed = name.trim();
    setModal({
      kind: 'new-product',
      initial: trimmed === '' ? undefined : { name: trimmed },
    });
  };
  const onAddTemp = (name: string) => {
    const trimmed = name.trim();
    setModal({
      kind: 'new-product',
      initial: trimmed === '' ? { is_temp: true } : { name: trimmed, is_temp: true },
    });
  };
  const onScanBarcode = () => {
    setModal({ kind: 'barcode-scanner' });
  };

  // BarcodeScanner handler
  const onScannerCloseStart = () => {
    // Cancellation owns navigation immediately, including the closing fade.
    flowGenRef.current += 1;
  };

  const onBarcodeDetect = async (code: string) => {
    const myGen = flowGenRef.current;
    try {
      const result = await api<BarcodeLookupResponse>(
        `/products/barcode/${encodeURIComponent(code)}`, { session: scope },
      );
      if (myGen !== flowGenRef.current) return;
      if (result.kind === 'own') {
        setModal({ kind: 'amount-picker', product: result.product, entry: undefined });
      } else {
        // 'template' — another user has this barcode. Open the new-product
        // form prefilled; saving creates the scanning user's own copy.
        setModal({ kind: 'new-product', initial: result.template });
      }
    } catch (err) {
      if (myGen !== flowGenRef.current) return;
      if (err instanceof ApiError && err.status === 404) {
        setModal({ kind: 'new-product', initial: { barcode: code } });
      } else {
        setModal({ kind: 'add-picker' });
        reportError(err instanceof Error ? err.message : "Couldn't look up barcode");
      }
    }
  };

  // Scan-from-form: open the scanner, preserve enough context to return to
  // the same form with the scanned code merged into the barcode field.
  const onScanBarcodeFromForm = (draftSoFar: Partial<ProductDraft>) => {
    if (modal.kind === 'new-product') {
      setModal({
        kind: 'barcode-scanner-fill',
        returnTo: 'new',
        draftSoFar,
      });
    } else if (modal.kind === 'edit-product') {
      setModal({
        kind: 'barcode-scanner-fill',
        returnTo: 'edit',
        draftSoFar,
        editProduct: modal.product,
        editEntry: modal.entry,
        ...(modal.entryDraft !== undefined ? { entryDraft: modal.entryDraft } : {}),
      });
    }
  };

  const onBarcodeFillDetect = (code: string) => {
    if (modal.kind !== 'barcode-scanner-fill') return;
    setModal(barcodeFillReturnState(modal, code));
  };

  const onBarcodeFillClose = () => {
    if (modal.kind !== 'barcode-scanner-fill') return;
    setModal(barcodeFillReturnState(modal));
  };

  const onProductSave = async (draft: ProductDraft): Promise<void> => {
    const myGen = flowGenRef.current;
    try {
      const saved = await createProduct(draft);
      if (myGen !== flowGenRef.current) return;
      setModal({ kind: 'amount-picker', product: saved, entry: undefined });
    } catch (err) {
      if (myGen !== flowGenRef.current) return;
      reportError(err instanceof Error ? err.message : "Couldn't save product");
      // Leave the modal open so the user can retry; 401 is handled by api.ts.
    }
  };

  const onEditProduct = (product: Product, entryDraft: EntryEditorDraft) => {
    if (modal.kind !== 'amount-picker') return;
    setModal({ kind: 'edit-product', product, entry: modal.entry, entryDraft });
  };

  const onEditProductClose = () => {
    if (modal.kind !== 'edit-product') return;
    setModal({ kind: 'amount-picker', product: modal.product, entry: modal.entry,
      ...(modal.entryDraft !== undefined ? { entryDraft: modal.entryDraft } : {}),
    });
  };

  const onProductEditSave = async (draft: ProductDraft): Promise<void> => {
    if (modal.kind !== 'edit-product') return;
    const productId = modal.product.id;
    const myGen = flowGenRef.current;
    const { is_temp: _unused, high_quality_protein, ...fields } = draft;
    const putBody = high_quality_protein === modal.product.high_quality_protein
      ? fields
      : { ...fields, high_quality_protein };
    try {
      const saved = await updateProduct(productId, putBody);
      if (myGen === flowGenRef.current) {
        if (modal.entry === undefined) setModal({ kind: 'none' });
        else setModal({ kind: 'amount-picker', product: saved, entry: modal.entry,
          ...(modal.entryDraft !== undefined ? { entryDraft: modal.entryDraft } : {}),
        });
      }
    } catch (err) {
      if (myGen !== flowGenRef.current) return;
      reportError(err instanceof Error ? err.message : "Couldn't save product");
    }
  };

  const onProductDelete = async (): Promise<void> => {
    if (modal.kind !== 'edit-product') return;
    const productId = modal.product.id;
    const myGen = flowGenRef.current;
    try {
      await deleteProduct(productId);
      if (myGen === flowGenRef.current) setModal({ kind: 'none' });
    } catch (err) {
      if (myGen !== flowGenRef.current) return;
      reportError(err instanceof Error ? err.message : "Couldn't delete product");
    }
  };

  // AmountPicker handlers
  const onAmountConfirm = ({ product_id, unit, amount, local_time }: AmountSelection) => {
    if (modal.kind !== 'amount-picker') return;
    const { entry } = modal;

    if (entry !== undefined) {
      const patch: EntryUpdate = {};
      if (product_id !== entry.product.id) patch.product_id = product_id;
      if (amount !== entry.amount || unit !== entry.product.unit) patch.amount = amount;
      if (local_time !== undefined && local_time !== entry.local_time) patch.local_time = local_time;
      if (Object.keys(patch).length > 0) void updateEntry(entry.id, patch).catch((err) => {
        reportError(err instanceof Error ? err.message : "Couldn't update entry");
      });
    } else {
      const now = new Date();
      addEntry({
        product_id,
        amount,
        local_date: selectedKey,
        local_time: toLocalTimeString(now),
      }).catch((err) => {
        reportError(err instanceof Error ? err.message : "Couldn't add entry");
      });
    }
    closeModal();
  };

  const onAmountDelete = () => {
    if (modal.kind !== 'amount-picker' || modal.entry === undefined) return;
    const toDelete = modal.entry;
    removeEntry(toDelete.id, toDelete.local_date).catch((err) => {
      reportError(err instanceof Error ? err.message : "Couldn't remove entry");
    });
    closeModal();
  };

  const onLogout = async () => {
    // Start with this session's bearer, then immediately unmount its caches.
    void api<{ ok: true }>('/auth/logout', { method: 'POST', session: scope }).catch(() => {});
    clearStoredSession();
  };

  return (
    <>
      <TransientErrorToast message={transientError} exiting={errorExiting} />

      <Home
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        weekStart={weekStart}
        onChangeWeek={setWeekStart}
        entries={entriesForSelected}
        loaded={selectedLoaded}
        totalsByDate={weekTotals}
        goals={goals}
        goalHistory={snapshot?.goal_history}
        noticeVersion={snapshot?.mcp_notice_version ?? null}
        onDismissNotice={dismissNotice}
        onAddEntry={onAddEntry}
        onEditEntry={onEditEntry}
        onDeleteEntries={onDeleteEntries}
        onMarkTagged={onMarkTagged}
        onCreateGroup={onStartCreateGroup}
        onMarkGroupTagged={onMarkGroupTagged}
        onEditGroup={onEditEntryGroup}
        selectionResetVersion={selectionResetVersion}
        onOpenSettings={() => setModal({ kind: 'settings' })}
        onOpenConnectionGuide={() => setModal({ kind: 'settings', initialGuide: true })}
        onOpenWeights={() => setModal({ kind: 'weights' })}
      />

      <SheetOverlay
        visible={isSheetModal(modal.kind)}
        exiting={sheetExiting}
        onClick={() => activeSheetCloseRef.current?.()}
      />

      <AppModals
        modal={modal}
        refreshVersion={refreshVersion}
        onRefreshError={onRefreshError}
        dayGoals={goals}
        currentGoals={currentGoals}
        settingsReady={snapshot !== undefined}
        settingsLoadError={settingsLoadError}
        onRetrySettings={retrySettings}
        goalHistory={snapshot?.goal_history}
        entriesForSelected={entriesForSelected}
        addedProductIds={addedProductIds}
        userEmail={user.email}
        registerSheetClose={registerSheetClose}
        notifySheetExit={notifySheetExit}
        handlers={{
          closeModal,
          onAddEntry,
          onPick,
          onCreateNew,
          onAddTemp,
          onScanBarcode,
          onProductSave,
          onScanBarcodeFromForm,
          onAmountDelete,
          onAmountConfirm,
          onEditProduct,
          onProductEditSave,
          onProductDelete,
          onEditProductClose,
          onSaveGoals,
          onLogout,
          onCreateEntryGroup,
          onRenameEntryGroup,
          onUngroupEntries,
          onBarcodeDetect,
          onScannerCloseStart,
          onBarcodeFillDetect,
          onBarcodeFillClose,
        }}
      />
    </>
  );
}
