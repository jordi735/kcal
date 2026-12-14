// App shell — owns top-level state, routes between screens/modals.

import type { ComponentChildren } from 'preact';
import { useContext, useMemo, useRef, useState } from 'preact/hooks';
import type { EntryGroup, EntryUpdate, EntryWithMacros } from './types';
import { getMonday, toLocalDateString, toLocalTimeString } from './dates';
import { Login, LoginForm } from './screens/Login';
import { ConnectionPage, Landing } from './screens/Landing';
import { guidePath, SignedOutGuide, type ChatApp } from './components/ConnectionGuide';
import { OAuthConnect } from './screens/OAuthConnect';
import { ChooseTheme } from './screens/ChooseTheme';
import { McpNotice } from './components/McpNotice';
import { Home } from './screens/Home';
import { goalsForDay, type GoalSettings } from './goals';
import { accountServices, TrackerContext, type TrackerServices } from './trackerServices';
import { DemoBar, type DemoActions } from './demo/DemoBar';
import { useDemoData } from './demo/useDemoData';
import type { AmountSelection } from './modals/AmountPicker';
import { AppModals } from './components/AppModals';
import { TransientErrorToast } from './components/TransientErrorToast';
import { useModalNavigation } from './hooks/useModalNavigation';
import { useFoodData, type TrackerFood } from './hooks/useFoodData';
import { useAppRefresh } from './hooks/useAppRefresh';
import { useTransientError } from './hooks/useTransientError';
import { useSessionState, type AuthenticatedSession } from './hooks/useSessionState';
import { useSettings } from './hooks/useSettings';
import { useInitialThemeChoice } from './hooks/useTheme';
import { MAX_ENTRY_GROUP_MEMBERS } from '../shared/constraints';
import { userToGoals } from './session';
import { oauthRequestId, requestLoginCode, verifyLoginCode } from './api';

export function App() {
  const session = useSessionState();
  const request = oauthRequestId();
  const guide = useRef<ChatApp | null>(null);
  const login = {
    onRequestCode: (email: string) => requestLoginCode(session.scope, email),
    onVerifyCode: (email: string, code: string) => verifyLoginCode(session.scope, email, code, () => {
      // Only a successful sign-in on this page asks to leave the guide.
      guide.current = null;
    }),
  };
  if (request !== null) {
    return session.user === null ? <Login key={session.scope.generation} {...login} />
      : <OAuthConnect key={session.scope.generation} request={request} session={session.scope} />;
  }

  // Public instructions remain available when OAuth signs in through another tab.
  const path = window.location.pathname;
  if (path === guidePath('claude')) return <ConnectionPage initialApp="claude" />;
  if (path === guidePath('chatgpt') || path === '/connect') return <ConnectionPage initialApp="chatgpt" />;
  // Another tab's bearer and cached user arrive in separate storage events.
  // Preserve the visible public guide before retiring the signed-out screen.
  if (session.scope.token !== null && guide.current !== null) return <ConnectionPage initialApp={guide.current} />;
  if (session.user === null) {
    return (
      <SignedOutGuide.Provider value={guide}>
        <Landing key={session.scope.generation} Demo={DemoEntry}>
          <LoginForm {...login} />
        </Landing>
      </SignedOutGuide.Provider>
    );
  }
  return <AccountTracker key={session.scope.generation} session={session} />;
}

function useTrackerView(choosingTheme = false) {
  const { transientError, errorExiting, reportError } = useTransientError();
  const { refreshVersion, onRefreshError } = useAppRefresh(reportError);
  const navigation = useModalNavigation(reportError);
  const today = new Date();
  const todayKey = toLocalDateString(today);
  // Preload today's log while choosing. Pin the day and week only when
  // Home opens, so crossing midnight never moves an active tracker.
  const openedOn = useRef<Date | null>(null);
  if (!choosingTheme && openedOn.current === null) openedOn.current = today;
  const firstDay = openedOn.current ?? today;
  const firstWeek = useMemo(() => getMonday(firstDay), [toLocalDateString(firstDay)]);
  const [selectedDate = firstDay, setSelectedDate] = useState<Date>();
  const [weekStart = firstWeek, setWeekStart] = useState<Date>();
  const selectedKey = toLocalDateString(selectedDate);
  return {
    transientError, errorExiting, reportError, refreshVersion, onRefreshError, navigation,
    selectedDate, setSelectedDate, weekStart, setWeekStart, todayKey, selectedKey,
  };
}

function AccountTracker({ session }: { session: AuthenticatedSession }) {
  const scope = useRef(session.scope).current;
  const themeChoice = useInitialThemeChoice();
  const view = useTrackerView(themeChoice === 'choosing');
  const { selectedKey, todayKey, weekStart, refreshVersion, onRefreshError } = view;
  const { food, adoptProduct } = useFoodData(
    scope, { selectedDate: selectedKey, today: todayKey, weekStart }, refreshVersion, onRefreshError,
  );
  const { email } = session.user;
  const services = useMemo(() => accountServices(scope, email, adoptProduct), [scope, email, adoptProduct]);
  const { snapshot, save, loadError, retry, dismissNotice } = useSettings(
    scope, session.user, refreshVersion, onRefreshError,
  );
  // Keep the normal session checks and initial reads running while choosing.
  if (themeChoice === 'choosing') return <>
    <TransientErrorToast message={view.transientError} exiting={view.errorExiting} />
    <ChooseTheme />
  </>;

  const version = snapshot?.mcp_notice_version ?? null;
  return (
    <Tracker
      focusHome={themeChoice === 'confirmed'}
      view={view}
      services={services}
      food={food}
      settings={{
        goals: snapshot ?? userToGoals(session.user),
        goalHistory: snapshot?.goal_history,
        onSave: save,
        onRetry: loadError && !snapshot ? retry : undefined,
      }}
      banner={version !== null && (
        <McpNotice
          version={version}
          onDismiss={dismissNotice}
          onOpenGuide={() => view.navigation.setModal({ kind: 'settings', initialGuide: true })}
        />
      )}
    />
  );
}

function DemoEntry(actions: DemoActions) {
  return useInitialThemeChoice() === 'choosing'
    ? <ChooseTheme onExitDemo={actions.onExit} />
    : <DemoTracker {...actions} />;
}

function DemoTracker(actions: DemoActions) {
  const view = useTrackerView();
  const guide = useContext(SignedOutGuide);
  const { food, services, snapshot, save } = useDemoData(view.selectedKey);
  // A dismissed guide stays mounted during the Sheet exit. Another tab's
  // sign-in should preserve only a guide the visitor is still reading.
  return (
    <SignedOutGuide.Provider value={view.navigation.sheetExiting ? null : guide}>
      <Tracker
        view={view}
        services={services}
        food={food}
        settings={{ goals: snapshot, goalHistory: snapshot.goal_history, onSave: save, onRetry: undefined }}
        banner={<DemoBar {...actions} />}
      />
    </SignedOutGuide.Provider>
  );
}

type TrackerProps = {
  focusHome?: boolean;
  view: ReturnType<typeof useTrackerView>;
  services: TrackerServices;
  food: TrackerFood;
  settings: GoalSettings;
  banner: ComponentChildren;
};

function Tracker({ focusHome = false, view, services, food, settings, banner }: TrackerProps) {
  const {
    transientError, errorExiting, reportError, refreshVersion, onRefreshError, navigation,
    selectedDate, setSelectedDate, weekStart, setWeekStart, todayKey, selectedKey,
  } = view;
  const { modal, setModal } = navigation;
  const { entriesByDate, weekTotals, dayLoad } = food;
  const { goalHistory } = settings;
  const dayGoals = goalsForDay(settings, selectedKey);

  const entriesForSelected = entriesByDate[selectedKey] ?? [];
  const todayEntries = entriesByDate[todayKey] ?? [];
  const addedProductIds = useMemo(
    () => new Set(todayEntries.map((e) => e.product.id)),
    [todayEntries],
  );

  const onAddEntry = () => setModal({ kind: 'add-picker' });

  const onEditEntry = (entry: EntryWithMacros) => {
    setModal({ kind: 'amount-picker', product: entry.product, entry });
  };

  const onDeleteEntries = (list: EntryWithMacros[]) => {
    for (const entry of list) {
      food.remove(entry.id, entry.local_date).catch((err) => {
        reportError(err instanceof Error ? err.message : "Couldn't remove entry");
      });
    }
  };

  const onMarkTagged = (list: EntryWithMacros[], tagged: boolean) => {
    for (const entry of list) {
      if (entry.tagged === tagged) continue;
      food.update(entry.id, { tagged }).catch((err) => {
        reportError(err instanceof Error ? err.message : "Couldn't update entry");
      });
    }
  };

  const onStartCreateGroup = (list: EntryWithMacros[], onCreated: () => void) => {
    if (list.length > MAX_ENTRY_GROUP_MEMBERS) {
      reportError('Groups can contain at most 1,000 items.');
      return;
    }
    setModal({ kind: 'entry-group-create', entryIds: list.map((entry) => entry.id), onCreated });
  };

  const onMarkGroupTagged = (groupId: number, tagged: boolean) => {
    food.toggleGroupTagged(groupId, tagged).catch((err) => {
      reportError(err instanceof Error ? err.message : "Couldn't update group");
    });
  };

  const onEditEntryGroup = (group: EntryGroup) => {
    setModal({ kind: 'entry-group-edit', group });
  };

  const onAmountConfirm = (
    entry: EntryWithMacros | undefined, { product_id, unit, amount, local_time }: AmountSelection,
  ) => {
    if (entry !== undefined) {
      const patch: EntryUpdate = {};
      // A time-only edit must not resend a stale portion after a refresh.
      // Only a replacement needs an explicit amount across units.
      const replacement = product_id !== entry.product.id;
      const linked = entriesForSelected.find(item => item.id === entry.id) ?? entry;
      if (replacement) patch.product_id = product_id;
      if (amount !== entry.amount || (replacement && unit !== linked.product.unit)) patch.amount = amount;
      if (local_time !== undefined && local_time !== entry.local_time) patch.local_time = local_time;
      if (Object.keys(patch).length > 0) void food.update(entry.id, patch).catch((err) => {
        reportError(err instanceof Error ? err.message : "Couldn't update entry");
      });
    } else {
      const now = new Date();
      food.add({
        product_id,
        amount,
        local_date: selectedKey,
        local_time: toLocalTimeString(now),
      }).catch((err) => {
        reportError(err instanceof Error ? err.message : "Couldn't add entry");
      });
    }
  };

  return (
    <TrackerContext.Provider value={services}>
      <TransientErrorToast message={transientError} exiting={errorExiting} />

      <Home
        focusOnMount={focusHome}
        banner={banner}
        covered={modal.kind !== 'none'}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        weekStart={weekStart}
        onChangeWeek={setWeekStart}
        entries={entriesForSelected}
        dayLoad={dayLoad}
        totalsByDate={weekTotals}
        dayGoals={dayGoals}
        goalHistory={goalHistory}
        onAddEntry={onAddEntry}
        onEditEntry={onEditEntry}
        onDeleteEntries={onDeleteEntries}
        onMarkTagged={onMarkTagged}
        onCreateGroup={onStartCreateGroup}
        onMarkGroupTagged={onMarkGroupTagged}
        onEditGroup={onEditEntryGroup}
        onOpenSettings={() => setModal({ kind: 'settings' })}
        onOpenWeights={() => setModal({ kind: 'weights' })}
      />

      <AppModals
        navigation={navigation}
        food={food}
        settings={settings}
        refreshVersion={refreshVersion}
        onRefreshError={onRefreshError}
        dayGoals={dayGoals}
        entries={entriesForSelected}
        addedProductIds={addedProductIds}
        onAmountConfirm={onAmountConfirm}
        onDeleteEntry={entry => onDeleteEntries([entry])}
      />
    </TrackerContext.Provider>
  );
}
