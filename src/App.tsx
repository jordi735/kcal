// App shell — owns top-level state, routes between screens/modals.

import { useMemo, useRef, useState } from 'preact/hooks';
import type {
  BarcodeLookupResponse,
  EntryGroup,
  EntryUpdate,
  EntryWithMacros,
  Product,
} from './types';
import { getMonday, toLocalDateString, toLocalTimeString } from './dates';
import { Login, LoginForm } from './screens/Login';
import { ConnectionPage, Landing } from './screens/Landing';
import { guidePath, type ChatApp } from './components/ConnectionGuide';
import { OAuthConnect } from './screens/OAuthConnect';
import { Home } from './screens/Home';
import type { ProductDraft } from './modals/NewProductForm';
import type { AmountSelection, EntryEditorDraft } from './modals/AmountPicker';
import { AppModals } from './components/AppModals';
import { SheetOverlay } from './components/SheetOverlay';
import { TransientErrorToast } from './components/TransientErrorToast';
import { useModalNavigation } from './hooks/useModalNavigation';
import { useFoodData } from './hooks/useFoodData';
import { useAppRefresh } from './hooks/useAppRefresh';
import { useTransientError } from './hooks/useTransientError';
import { useSessionState, type AuthenticatedSession } from './hooks/useSessionState';
import { useSettings } from './hooks/useSettings';
import { resolveGoals } from '../shared/goals';
import { MAX_ENTRY_GROUP_MEMBERS } from '../shared/constraints';
import { barcodeFillReturnState, isSheetModal, returnToAmountPicker } from './modalState';
import { userToGoals } from './session';
import { api, ApiError, clearStoredSession, oauthRequestId, requestLoginCode, verifyLoginCode } from './api';

export function App() {
  const session = useSessionState();
  const request = oauthRequestId();
  const [guide, setGuide] = useState<ChatApp | null>(null);
  const login = { onRequestCode: requestLoginCode, onVerifyCode: verifyLoginCode };
  if (request !== null) {
    return session === null ? <Login {...login} />
      : <OAuthConnect key={session.scope.generation} request={request} session={session.scope} />;
  }

  // Public instructions remain available when OAuth signs in through another tab.
  const path = window.location.pathname;
  if (path === guidePath('claude')) return <ConnectionPage initialApp="claude" />;
  if (path === guidePath('chatgpt') || path === '/connect') return <ConnectionPage initialApp="chatgpt" />;
  if (session === null) {
    return (
      <Landing guide={guide} onGuide={setGuide}>
        <LoginForm onRequestCode={requestLoginCode} onVerifyCode={(email, code) => {
          // A sign-in started on this page is an explicit request to open the tracker.
          setGuide(null);
          return verifyLoginCode(email, code);
        }} />
      </Landing>
    );
  }
  if (guide !== null) return <ConnectionPage initialApp={guide} />;
  return <Tracker key={session.scope.generation} session={session} />;
}

function Tracker({ session }: { session: AuthenticatedSession }) {
  const scope = useRef(session.scope).current;
  const user = session.user;
  const { transientError, errorExiting, reportError } = useTransientError();
  const { refreshVersion, onRefreshError } = useAppRefresh(reportError);
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const todayKey = toLocalDateString(new Date());
  const selectedKey = toLocalDateString(selectedDate);
  const {
    entriesByDate,
    weekTotals,
    loadedDates,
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
  } = useFoodData(scope, { selectedDate: selectedKey, today: todayKey, weekStart }, refreshVersion, onRefreshError);
  const {
    modal, setModal, runModalAction, sheetExiting, registerSheetClose,
    requestSheetClose, notifySheetExit, onScannerCloseStart,
  } = useModalNavigation(reportError);
  const [selectionResetVersion, setSelectionResetVersion] = useState(0);

  const entriesForSelected = entriesByDate[selectedKey] ?? [];
  const selectedLoaded = loadedDates.has(selectedKey);
  const todayEntries = entriesByDate[todayKey] ?? [];
  const addedProductIds = useMemo(
    () => new Set(todayEntries.map((e) => e.product.id)),
    [todayEntries],
  );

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
    await runModalAction(async () => {
      await createGroup({ name, entry_ids: modal.entryIds });
      setSelectionResetVersion((version) => version + 1);
      return { kind: 'none' };
    }, "Couldn't create group");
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
    await runModalAction(async () => {
      await renameGroup(modal.group.id, name);
      return { kind: 'none' };
    }, "Couldn't rename group");
  };

  const onUngroupEntries = async (): Promise<void> => {
    if (modal.kind !== 'entry-group-edit') return;
    await runModalAction(async () => {
      await ungroup(modal.group);
      return { kind: 'none' };
    }, "Couldn't ungroup entries");
  };

  // AddPicker handlers
  const onPick = async (product: Product) => {
    if (product.is_mine !== false) {
      setModal({ kind: 'amount-picker', product, entry: undefined });
      return;
    }

    // Global search results need an owned copy before they can be logged.
    await runModalAction(async () => {
      const owned = await adoptProduct(product.id);
      return { kind: 'amount-picker', product: owned, entry: undefined };
    }, "Couldn't add product");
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

  const onBarcodeDetect = (code: string) => runModalAction(async () => {
    try {
      const result = await api<BarcodeLookupResponse>(
        `/products/barcode/${encodeURIComponent(code)}`, { session: scope },
      );
      if (result.kind === 'own') {
        return { kind: 'amount-picker', product: result.product, entry: undefined };
      }
      return { kind: 'new-product', initial: result.template };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return { kind: 'new-product', initial: { barcode: code } };
      }
      throw error;
    }
  }, "Couldn't look up barcode", { kind: 'add-picker' });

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

  const onProductSave = (draft: ProductDraft) => runModalAction(async () => {
    const saved = await createProduct(draft);
    return { kind: 'amount-picker', product: saved, entry: undefined };
  }, "Couldn't save product");

  const onEditProduct = (product: Product, entryDraft: EntryEditorDraft) => {
    if (modal.kind !== 'amount-picker') return;
    setModal({ kind: 'edit-product', product, entry: modal.entry, entryDraft });
  };

  const onEditProductClose = () => {
    if (modal.kind !== 'edit-product') return;
    setModal(returnToAmountPicker(modal));
  };

  const onProductEditSave = async (draft: ProductDraft): Promise<void> => {
    if (modal.kind !== 'edit-product') return;
    const { is_temp: _unused, high_quality_protein, ...fields } = draft;
    const putBody = high_quality_protein === modal.product.high_quality_protein
      ? fields
      : { ...fields, high_quality_protein };

    await runModalAction(async () => {
      const saved = await updateProduct(modal.product.id, putBody);
      if (modal.entry === undefined) return { kind: 'none' };
      return returnToAmountPicker(modal, saved);
    }, "Couldn't save product");
  };

  const onProductDelete = async (): Promise<void> => {
    if (modal.kind !== 'edit-product') return;
    await runModalAction(async () => {
      await deleteProduct(modal.product.id);
      return { kind: 'none' };
    }, "Couldn't delete product");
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
    onDeleteEntries([modal.entry]);
    closeModal();
  };

  const onLogout = () => {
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
        onClick={requestSheetClose}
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
