// Week strip: week number, prev/next, 7 day pills with dots for progress.
// Layout is a 3-week carousel track (prev / current / next) inside .days,
// so a horizontal swipe reveals neighbors 1:1 and commits animate the
// neighbor fully into view before state swaps. Pointer events axis-lock
// on first move so vertical gestures pass through to page scroll.

import { resolveGoals } from '../../shared/goals';
import type { TargetedPointerEvent } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { GoalHistoryItem, Macros } from '../types';
import { cssVars } from '../styles';
import {
  addDays,
  DAY_LETTERS,
  MONTH_NAMES,
  getWeekNumber,
  isSameDay,
  toLocalDateString,
  weekDays,
} from '../dates';
import { ArrowLeftIcon, ArrowRightIcon } from './Icon';
import styles from './WeekStrip.module.css';

const AXIS_LOCK_PX = 8;
const COMMIT_THRESHOLD_PX = 50;

// Track has 3 grids, each 1/3 of track width. -33.333% centers the
// current week in the viewport; -66.666% slides to next, 0% to prev.
const TRACK_CENTER = 'translateX(-33.333%)';
const TRACK_NEXT = 'translateX(-66.666%)';
const TRACK_PREV = 'translateX(0%)';

type WeekStripProps = {
  selectedDate: Date;
  onSelectDate: (d: Date) => void;
  weekStart: Date;
  onChangeWeek: (monday: Date) => void;
  totalsByDate: Record<string, Macros>;
  goalHistory: GoalHistoryItem[] | undefined;
};

type DayPillProps = {
  date: Date;
  dayLetter: string;
  isSelected: boolean;
  isToday: boolean;
  progress: number;
  onSelect: (d: Date) => void;
};

type WeekGridProps = {
  adjacent?: boolean;
  monday: Date;
  selectedDate: Date;
  today: Date;
  totalsByDate: Record<string, Macros>;
  goalHistory: GoalHistoryItem[] | undefined;
  onSelect: (d: Date) => void;
};

const cx = (...xs: (string | false | null | undefined)[]) =>
  xs.filter(Boolean).join(' ');

function DayPill({ date, dayLetter, isSelected, isToday, progress, onSelect }: DayPillProps) {
  const dotOpacity = progress > 0 ? Math.max(0.4, progress) : 0;

  return (
    <button
      aria-pressed={isSelected}
      onClick={() => onSelect(date)}
      className={cx(
        styles.pill,
        isToday && styles.today,
        isSelected && styles.selected,
        progress > 0 && styles.hasProgress,
        progress > 0.9 && styles.complete,
      )}
    >
      <span className={`mono tiny ${styles.dayLetter}`}>{dayLetter}</span>
      <span className={`mono ${styles.dayNum}`}>{date.getDate()}</span>
      <div
        className={styles.dot}
        style={cssVars({ '--dot-opacity': dotOpacity })}
      />
    </button>
  );
}

function WeekGrid({
  adjacent = false,
  monday,
  selectedDate,
  today,
  totalsByDate,
  goalHistory,
  onSelect,
}: WeekGridProps) {
  const days = weekDays(monday);
  return (
    <div className={styles.weekGrid} inert={adjacent}>
      {days.map((d, i) => {
        const isSelected = isSameDay(d, selectedDate);
        const isToday = isSameDay(d, today);
        const key = toLocalDateString(d);
        const totals = totalsByDate[key];
        const goal = goalHistory === undefined ? null : resolveGoals(goalHistory, key);
        const progress = totals && goal !== null && goal.kcal > 0 ? Math.min(1, totals.kcal / goal.kcal) : 0;
        const dayLetter = DAY_LETTERS[i] ?? '';
        return (
          <DayPill
            key={key}
            date={d}
            dayLetter={dayLetter}
            isSelected={isSelected}
            isToday={isToday}
            progress={progress}
            onSelect={onSelect}
          />
        );
      })}
    </div>
  );
}

export function WeekStrip({
  selectedDate,
  onSelectDate,
  weekStart,
  onChangeWeek,
  totalsByDate,
  goalHistory,
}: WeekStripProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const animatingRef = useRef(false);
  const transitionEndRef = useRef<((event: TransitionEvent) => void) | null>(null);
  const dragRef = useRef({
    startX: 0,
    startY: 0,
    pointerId: -1,
    viewportWidth: 0,
    lock: null as 'x' | 'y' | null,
    active: false,
  });

  const clearTransitionEnd = (track: HTMLDivElement) => {
    if (transitionEndRef.current === null) return;
    track.removeEventListener('transitionend', transitionEndRef.current);
    transitionEndRef.current = null;
  };

  // After weekStart changes (from an arrow click OR a committed swipe),
  // snap the track back to center synchronously — before paint — so the
  // newly-rendered middle grid lands in the viewport without a one-frame
  // flash of the wrong grid at the old committed position.
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track === null) return;
    clearTransitionEnd(track);
    track.classList.remove('week-strip--snap');
    track.style.transform = TRACK_CENTER;
    animatingRef.current = false;
    return () => clearTransitionEnd(track);
  }, [weekStart]);

  const today = new Date();
  const firstDay = weekStart;
  const lastDay = addDays(weekStart, 6);
  const prevMonday = addDays(weekStart, -7);
  const nextMonday = addDays(weekStart, 7);
  const weekNum = getWeekNumber(firstDay);
  const firstYear = firstDay.getFullYear();
  const lastYear = lastDay.getFullYear();

  const monthLabel = (() => {
    const firstMonthName = MONTH_NAMES[firstDay.getMonth()] ?? '';
    const lastMonthName = MONTH_NAMES[lastDay.getMonth()] ?? '';
    if (firstDay.getMonth() === lastDay.getMonth()) {
      return `${firstMonthName.slice(0, 3).toUpperCase()} ${firstYear}`;
    }
    if (firstYear !== lastYear) {
      return `${firstMonthName.slice(0, 3).toUpperCase()} ${firstYear}–${lastMonthName.slice(0, 3).toUpperCase()} ${lastYear}`;
    }
    return `${firstMonthName.slice(0, 3).toUpperCase()}–${lastMonthName.slice(0, 3).toUpperCase()} ${firstYear}`;
  })();

  const shiftWeek = (deltaWeeks: number) => {
    onChangeWeek(addDays(weekStart, deltaWeeks * 7));
  };

  const snapTrackBack = () => {
    const track = trackRef.current;
    if (track === null) return;
    clearTransitionEnd(track);
    const onEnd = (event: TransitionEvent) => {
      if (event.target !== track || event.propertyName !== 'transform') return;
      clearTransitionEnd(track);
      track.classList.remove('week-strip--snap');
    };
    transitionEndRef.current = onEnd;
    track.addEventListener('transitionend', onEnd);
    track.classList.add('week-strip--snap');
    track.style.transform = TRACK_CENTER;
  };

  const commitTrack = (direction: 1 | -1) => {
    const track = trackRef.current;
    if (track === null) return;
    clearTransitionEnd(track);
    animatingRef.current = true;
    const onEnd = (event: TransitionEvent) => {
      if (event.target !== track || event.propertyName !== 'transform') return;
      clearTransitionEnd(track);
      // useLayoutEffect clears the snap class, resets transform to
      // TRACK_CENTER, and flips animatingRef off in the same render.
      shiftWeek(direction);
    };
    transitionEndRef.current = onEnd;
    track.addEventListener('transitionend', onEnd);
    track.classList.add('week-strip--snap');
    track.style.transform = direction === 1 ? TRACK_NEXT : TRACK_PREV;
  };

  const onPointerDown = (e: TargetedPointerEvent<HTMLDivElement>) => {
    if (animatingRef.current || !e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const viewportWidth = viewportRef.current?.clientWidth ?? 0;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
      viewportWidth,
      lock: null,
      active: true,
    };
    // Cancel any in-flight snap so the next translate is 1:1 with the finger.
    if (trackRef.current !== null) {
      clearTransitionEnd(trackRef.current);
      trackRef.current.classList.remove('week-strip--snap');
    }
  };

  const onPointerMove = (e: TargetedPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active || e.pointerId !== drag.pointerId) return;
    // A release outside the surface can precede pointer capture.
    if (e.pointerType !== 'touch' && (e.buttons & 1) === 0) return onPointerEnd(e);
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (drag.lock === null) {
      if (Math.abs(dx) < AXIS_LOCK_PX && Math.abs(dy) < AXIS_LOCK_PX) return;
      drag.lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (drag.lock === 'x') {
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
    if (drag.lock === 'x' && trackRef.current !== null) {
      const w = drag.viewportWidth;
      // Clamp to ±viewportWidth so the drag can't pan past the rendered
      // neighbors into empty space.
      const clamped = w > 0 ? Math.max(-w, Math.min(w, dx)) : dx;
      trackRef.current.style.transform = `translateX(calc(-33.333% + ${clamped}px))`;
    }
  };

  const onPointerEnd = (e: TargetedPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.startX;
    const lock = drag.lock;
    drag.active = false;
    drag.lock = null;
    if (lock !== 'x') return;
    if (e.type === 'pointerup' && Math.abs(dx) >= COMMIT_THRESHOLD_PX) {
      // Finger went left → slide forward in time (next week).
      commitTrack(dx < 0 ? 1 : -1);
    } else {
      snapTrackBack();
    }
  };

  return (
    <div
      className={styles.wrap}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <div className={`mono tiny caps ${styles.caption}`}>
        {monthLabel} · W{String(weekNum).padStart(2, '0')}
      </div>

      <div className={styles.row}>
        <button aria-label="Previous week" onClick={() => shiftWeek(-1)} className={styles.prevBtn}>
          <ArrowLeftIcon size={16} />
        </button>
        <div className={styles.days} ref={viewportRef}>
          <div className={styles.track} ref={trackRef}>
            <WeekGrid
              adjacent
              monday={prevMonday}
              selectedDate={selectedDate}
              today={today}
              totalsByDate={totalsByDate}
              goalHistory={goalHistory}
              onSelect={onSelectDate}
            />
            <WeekGrid
              monday={weekStart}
              selectedDate={selectedDate}
              today={today}
              totalsByDate={totalsByDate}
              goalHistory={goalHistory}
              onSelect={onSelectDate}
            />
            <WeekGrid
              adjacent
              monday={nextMonday}
              selectedDate={selectedDate}
              today={today}
              totalsByDate={totalsByDate}
              goalHistory={goalHistory}
              onSelect={onSelectDate}
            />
          </div>
        </div>
        <button aria-label="Next week" onClick={() => shiftWeek(1)} className={styles.nextBtn}>
          <ArrowRightIcon size={16} />
        </button>
      </div>
    </div>
  );
}
