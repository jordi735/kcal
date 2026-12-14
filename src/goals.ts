import { resolveGoals } from '../shared/goals';
import type { Goals, GoalHistoryItem } from './types';

export type GoalSettings = {
  goals: Goals;
  goalHistory: GoalHistoryItem[] | undefined;
  onRetry: (() => void) | undefined;
  onSave: (goals: Goals) => Promise<void>;
};

// An unavailable snapshot and a known gap before the first goal record
// have different messages. Neither can use today's editable defaults.
export type DayGoals =
  | { values: Goals | null; notice: null }
  | { values: null; notice: string };

export function goalsForDay({ goalHistory, onRetry }: GoalSettings, date: string): DayGoals {
  if (goalHistory === undefined) {
    return { values: null, notice: onRetry ? 'Goals unavailable' : 'Loading goals…' };
  }
  return { values: resolveGoals(goalHistory, date), notice: null };
}
