import type { EventFilters } from './types.js';
import { validateFilters } from './validation.js';

export type FilterField = 'types' | 'results' | 'severities' | 'source' | 'destination' |
  'applications' | 'ruleIds' | 'detection' | 'urlCategories' | 'period' | 'deviceIds';

const fields: FilterField[] = ['types', 'results', 'severities', 'source', 'destination',
  'applications', 'ruleIds', 'detection', 'urlCategories', 'period', 'deviceIds'];
const multipleFields = new Set<FilterField>(['types', 'results', 'severities', 'applications',
  'ruleIds', 'urlCategories', 'deviceIds']);

function cloneFilters(filters: EventFilters): EventFilters {
  return Object.fromEntries(Object.entries(filters).map(([field, value]) =>
    [field, Array.isArray(value) ? [...value] : value])) as EventFilters;
}

function sameValues(left?: string[], right?: string[]): boolean {
  const a = new Set(left || []), b = new Set(right || []);
  return a.size === b.size && [...a].every(value => b.has(value));
}

function sameDate(left?: string, right?: string): boolean {
  return left === right || !!left && !!right && Date.parse(left) === Date.parse(right);
}

export function activeFilterFields(filters: EventFilters, base: EventFilters): FilterField[] {
  return fields.filter(field => {
    if (field === 'period') return !sameDate(filters.from, base.from) || !sameDate(filters.to, base.to);
    if (field === 'deviceIds') return !sameValues(filters.deviceIds, base.deviceIds);
    const value = filters[field];
    return Array.isArray(value) ? value.length > 0 : typeof value === 'string' && value.trim().length > 0;
  });
}

export function resetEventFilters(base: EventFilters): EventFilters {
  const result: EventFilters = {};
  if (base.from !== undefined) result.from = base.from;
  if (base.to !== undefined) result.to = base.to;
  if (base.deviceIds !== undefined) result.deviceIds = [...base.deviceIds];
  return result;
}

export function removeFilterField(filters: EventFilters, field: FilterField, base: EventFilters): EventFilters {
  const result = cloneFilters(filters);
  if (field === 'period') {
    delete result.from;
    delete result.to;
    if (base.from !== undefined) result.from = base.from;
    if (base.to !== undefined) result.to = base.to;
  } else if (field === 'deviceIds') {
    delete result.deviceIds;
    if (base.deviceIds !== undefined) result.deviceIds = [...base.deviceIds];
  } else {
    delete result[field];
  }
  return result;
}

export function applyFilterField(
  filters: EventFilters,
  field: FilterField,
  value: string | string[] | { from?: string; to?: string }
): ReturnType<typeof validateFilters> {
  if (!fields.includes(field)) return {errors:{filters:'Неизвестное поле фильтра.'}};
  const result: Record<string, unknown> = {...cloneFilters(filters)};
  if (field === 'period') {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
      typeof value.from !== 'string' || !value.from.trim() || typeof value.to !== 'string' || !value.to.trim()) {
      return {errors:{period:'Укажите начало и конец периода.'}};
    }
    result.from = value.from;
    result.to = value.to;
  } else if (multipleFields.has(field)) {
    if (!Array.isArray(value) || !value.length || value.some(item => typeof item !== 'string' || !item.trim())) {
      return {errors:{[field]:'Укажите хотя бы одно непустое значение.'}};
    }
    result[field] = value.map(item => item.trim());
  } else {
    if (typeof value !== 'string' || !value.trim()) return {errors:{[field]:'Укажите значение условия.'}};
    result[field] = value.trim();
  }
  return validateFilters(result);
}
