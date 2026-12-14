// Home screen — week strip, flat entry list, selection strip, bottom macro summary.

import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { EntryGroup, EntryWithMacros, GoalHistoryItem, Macros } from '../types';
import type { DayGoals } from '../goals';
import type { DayLoad } from '../hooks/useFoodCache';
import { WeekStrip } from '../components/WeekStrip';
import { MacroSummary } from '../components/MacroSummary';
import { FoodRow } from '../components/FoodRow';
import { EntryGroupRow } from '../components/EntryGroupRow';
import { SelectionBar } from '../components/SelectionBar';
import { PlusIcon } from '../components/Icon';
import { useTrackerServices } from '../trackerServices';
import styles from './Home.module.css';

type HomeProps = {
  focusOnMount: boolean;
  banner?: ComponentChildren;
  covered: boolean;
  selectedDate: Date;
  onSelectDate: (d: Date) => void;
  weekStart: Date;
  onChangeWeek: (monday: Date) => void;
  entries: EntryWithMacros[];
  dayLoad: DayLoad;
  totalsByDate: Record<string, Macros>;
  dayGoals: DayGoals;
  goalHistory: GoalHistoryItem[] | undefined;
  onAddEntry: () => void;
  onEditEntry: (entry: EntryWithMacros) => void;
  onDeleteEntries: (entries: EntryWithMacros[]) => void;
  onMarkTagged: (entries: EntryWithMacros[], tagged: boolean) => void;
  onCreateGroup: (entries: EntryWithMacros[], onCreated: () => void) => void;
  onMarkGroupTagged: (groupId: number, tagged: boolean) => void;
  onEditGroup: (group: EntryGroup) => void;
  onOpenSettings: () => void;
  onOpenWeights: () => void;
};

type DayListItem =
  | { kind: 'entry'; entry: EntryWithMacros }
  | { kind: 'group'; group: EntryGroup; entries: EntryWithMacros[] };

function buildDayList(entries: EntryWithMacros[]): DayListItem[] {
  const byGroup = new Map<number, EntryWithMacros[]>();
  const result: DayListItem[] = [];
  for (const entry of entries) {
    if (entry.group === null) {
      result.push({ kind: 'entry', entry });
      continue;
    }

    // The first member fixes the group's position. Later members append to
    // that same row even when other foods were logged in between.
    const members = byGroup.get(entry.group.id);
    if (members) {
      members.push(entry);
      continue;
    }
    const first = [entry];
    byGroup.set(entry.group.id, first);
    result.push({
      kind: 'group',
      group: { ...entry.group, local_date: entry.local_date },
      entries: first,
    });
  }
  return result;
}

export function Home({
  focusOnMount,
  banner,
  covered,
  selectedDate,
  onSelectDate,
  weekStart,
  onChangeWeek,
  entries,
  dayLoad,
  totalsByDate,
  dayGoals,
  goalHistory,
  onAddEntry,
  onEditEntry,
  onDeleteEntries,
  onMarkTagged,
  onCreateGroup,
  onMarkGroupTagged,
  onEditGroup,
  onOpenSettings,
  onOpenWeights,
}: HomeProps) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<number>>(() => new Set());
  const demo = useTrackerServices().account === null;
  const home = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const previousDay = useRef({ date: selectedDate, count: entries.length });
  const opener = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (focusOnMount) home.current?.focus({ preventScroll: true });
  }, [focusOnMount]);

  // A demo day is always complete. A new row on the same day is a local
  // addition, so reveal it even when the phone only fits part of the log.
  useLayoutEffect(() => {
    if (demo && list.current) {
      if (previousDay.current.date !== selectedDate) list.current.scrollTop = 0;
      else if (entries.length > previousDay.current.count) list.current.scrollTop = list.current.scrollHeight;
    }
    previousDay.current = { date: selectedDate, count: entries.length };
  }, [demo, selectedDate, entries.length]);

  useLayoutEffect(() => {
    if (!covered) opener.current?.focus({ preventScroll: true });
  }, [covered]);

  // Reset selection when the user navigates to a different day.
  useEffect(() => {
    setSelectedIds(new Set());
    setExpandedGroupIds(new Set());
  }, [selectedDate]);

  const selectedEntries = useMemo(
    () => entries.filter((e) => selectedIds.has(e.id)),
    [entries, selectedIds],
  );
  // A product deletion can remove selected rows while its sheet is open.
  const selectionMode = selectedEntries.length > 0;
  const dayList = useMemo(() => buildDayList(entries), [entries]);

  const clearSelection = () => setSelectedIds(new Set());

  const toggleSelectMany = (members: EntryWithMacros[]) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected = members.every((entry) => next.has(entry.id));
      for (const entry of members) {
        if (allSelected) next.delete(entry.id);
        else next.add(entry.id);
      }
      return next;
    });
  };

  const toggleSelect = (entry: EntryWithMacros) => toggleSelectMany([entry]);

  const toggleExpanded = (groupId: number) => {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const handleDelete = () => {
    onDeleteEntries(selectedEntries);
    clearSelection();
  };

  const handleToggleTagged = (tagged: boolean) => {
    onMarkTagged(selectedEntries, tagged);
    clearSelection();
  };

  const canGroup =
    selectedEntries.length >= 2 && selectedEntries.every((entry) => entry.group === null);

  const groupSelection = () => {
    // Saving may finish after dismissal or navigation. Only clear the
    // selection that opened the group form, never a later one.
    onCreateGroup(selectedEntries, () => {
      setSelectedIds(current => current === selectedIds ? new Set() : current);
    });
  };

  const renderFoodRow = (entry: EntryWithMacros) => (
    <FoodRow
      key={entry.id}
      entry={entry}
      selected={selectedIds.has(entry.id)}
      selectionMode={selectionMode}
      onEdit={onEditEntry}
      onToggleSelect={toggleSelect}
      onToggleTagged={(en) => onMarkTagged([en], !en.tagged)}
    />
  );

  return (
    <main
      ref={home}
      aria-label="Home"
      tabIndex={-1}
      className={`${styles.shell}${demo ? ` ${styles.withBanner}` : ''}`}
      inert={covered}
      onClickCapture={event => {
        opener.current = event.detail === 0 && event.target instanceof Element
          ? event.target.closest('button') : null;
      }}
    >
      {banner}
      <WeekStrip
        selectedDate={selectedDate}
        onSelectDate={onSelectDate}
        weekStart={weekStart}
        onChangeWeek={onChangeWeek}
        totalsByDate={totalsByDate}
        goalHistory={goalHistory}
      />

      <div ref={list} className={`no-scroll ${styles.list}`}>
        {dayLoad.status === 'failed' && (
          <div className={styles.loadError} role="alert">
            Couldn't load the full day.
            <button type="button" className="btn-secondary" onClick={dayLoad.retry}>Retry</button>
          </div>
        )}
        {dayLoad.status === 'loading' && (
          <div className={`mono tiny caps ${styles.loading}`}>Loading...</div>
        )}
        {entries.length === 0 && dayLoad.status === 'ready' && (
          <button type="button" onClick={onAddEntry} className={styles.emptyBtn}>
            <div className={styles.plusIcon}>
              <PlusIcon size={20} />
            </div>
            <div className={`mono caps ${styles.emptyLabel}`}>No food logged</div>
            <div className={styles.emptyHint}>
              Tap here to log your first item of the day.
            </div>
          </button>
        )}
        {entries.length > 0 && (
          <div className={styles.dayRows}>
            {dayList.map((item) => {
              if (item.kind === 'entry') {
                return renderFoodRow(item.entry);
              }

              const expanded = expandedGroupIds.has(item.group.id);
              const allSelected = item.entries.every((entry) => selectedIds.has(entry.id));
              return (
                <div key={`group-${item.group.id}`} className={styles.groupBlock}>
                  <EntryGroupRow
                    group={item.group}
                    entries={item.entries}
                    expanded={expanded}
                    selected={allSelected}
                    selectionMode={selectionMode}
                    onToggleExpanded={() => toggleExpanded(item.group.id)}
                    onToggleSelect={() => toggleSelectMany(item.entries)}
                    onToggleTagged={(tagged) => onMarkGroupTagged(item.group.id, tagged)}
                    onEdit={() => onEditGroup(item.group)}
                  />
                  {expanded && (
                    <div className={styles.groupChildren}>
                      {item.entries.map(renderFoodRow)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <SelectionBar
        visible={selectionMode}
        selected={selectedEntries}
        onClear={clearSelection}
        onDelete={handleDelete}
        onToggleTagged={handleToggleTagged}
        canGroup={canGroup}
        onGroup={groupSelection}
      />

      <MacroSummary
        entries={dayLoad.status === 'ready' ? entries : null}
        dayGoals={dayGoals}
        onSettings={onOpenSettings}
        onWeights={onOpenWeights}
        onAdd={onAddEntry}
      />
    </main>
  );
}
