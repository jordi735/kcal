// Shared guard primitives for the server. Body parsing lives beside each route.
import { MAX_ENTRY_GROUP_MEMBERS } from '../shared/constraints.js';

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^\d{2}:\d{2}$/;
export const LOGIN_CODE_RE = /^\d{6}$/;

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function isPositiveInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v > 0;
}

export function parsePositiveInt(raw: string): number | null {
  const value = Number(raw);
  return isPositiveInt(value) ? value : null;
}

export function isEntryGroupMemberIds(value: unknown): value is number[] {
  return Array.isArray(value)
    && value.length >= 2 && value.length <= MAX_ENTRY_GROUP_MEMBERS
    && value.every(isPositiveInt)
    && new Set(value).size === value.length;
}
