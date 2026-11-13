import type { EventFilters, RuleInput } from './types.js';

export function ipv4Number(value: string): number | null {
  if (!/^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/.test(value)) return null;
  const parts = value.split('.').map(Number);
  if (parts.some(part => part > 255)) return null;
  return parts.reduce((total, part) => total * 256 + part, 0) >>> 0;
}
export function isAddress(value: string): boolean {
  if (value === 'Любой' || value === 'any') return true;
  const parts = value.split('/');
  if (parts.length > 2 || ipv4Number(parts[0]) === null) return false;
  return parts.length === 1 || /^(0|[1-9]|[12]\d|3[0-2])$/.test(parts[1]);
}
export function addressMatches(address: string, expression: string): boolean {
  if (expression === 'Любой' || expression === 'any') return true;
  if (!isAddress(expression)) return false;
  const [network, prefix] = expression.split('/');
  const candidate = ipv4Number(address), base = ipv4Number(network);
  if (candidate === null || base === null) return false;
  const mask = prefix === undefined ? 0xffffffff : Number(prefix) === 0 ? 0 : (0xffffffff << (32 - Number(prefix))) >>> 0;
  return (candidate & mask) === (base & mask);
}
export function validateRule(input: unknown): {value?: RuleInput; errors: Record<string, string>} {
  const errors: Record<string, string> = {};
  const data = (input && typeof input === 'object' && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name || name.length > 100) errors.name = 'Введите название от 1 до 100 символов.';
  const source = typeof data.source === 'string' ? data.source.trim() : '';
  const destination = typeof data.destination === 'string' ? data.destination.trim() : '';
  if (!isAddress(source)) errors.source = 'Введите IPv4, IPv4/маску 0–32 или «Любой».';
  if (!isAddress(destination)) errors.destination = 'Введите IPv4, IPv4/маску 0–32 или «Любой».';
  if (typeof data.protocol !== 'string' || !['any', 'TCP', 'UDP'].includes(data.protocol)) errors.protocol = 'Выберите «Любой», TCP или UDP.';
  if (data.protocol !== 'any' && (typeof data.port !== 'number' || !Number.isInteger(data.port) || data.port < 1 || data.port > 65535)) errors.port = 'Введите целый порт от 1 до 65535.';
  if (typeof data.action !== 'string' || !['allow', 'deny'].includes(data.action)) errors.action = 'Выберите действие.';
  if (Object.keys(errors).length) return {errors};
  return {errors, value: {name, source: source === 'any' ? 'Любой' : source, destination: destination === 'any' ? 'Любой' : destination, protocol: data.protocol as RuleInput['protocol'], port: data.protocol === 'any' ? null : data.port as number, action: data.action as RuleInput['action']}};
}
export function validateFilters(input: unknown): {value?: EventFilters; errors: Record<string, string>} {
  const errors: Record<string, string> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {errors:{filters:'Некорректные фильтры.'}};
  const data = input as Record<string, unknown>, result: Record<string, unknown> = {};
  const enums: Record<string, string[] | null> = {deviceIds:['ngfw-1','ngfw-2','ngfw-3'], types:['connection','ips','antivirus','url'], applications:null, results:['allowed','blocked','detected'], ruleIds:null, severities:['critical','high','medium','low','none'], urlCategories:null};
  for (const [key, value] of Object.entries(data)) {
    if (key === 'endpointSearch') {
      if (value === undefined) continue;
      if (typeof value !== 'string' || value.trim().length > 100) errors[key] = 'Введите поисковый запрос до 100 символов.';
      else if (value.trim()) result[key] = value.trim();
      continue;
    }
    if (value === undefined || value === '' || value === null) continue;
    if (key === 'from' || key === 'to') {
      if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) errors[key] = 'Укажите корректное время.';
      else result[key] = new Date(value).toISOString();
    } else if (key in enums) {
      if (!Array.isArray(value) || value.length > 100 || value.some(v => typeof v !== 'string' || v.length > 100 || (enums[key] && !enums[key]!.includes(v)))) errors[key] = 'Некорректное значение фильтра.';
      else if (value.length) result[key] = [...new Set(value)];
    } else if (key === 'source' || key === 'destination') {
      if (typeof value !== 'string' || !isAddress(value.trim())) errors[key] = 'Введите IPv4 или IPv4-подсеть.';
      else result[key] = value.trim();
    } else if (key === 'detection') {
      if (typeof value !== 'string' || value.length > 100) errors[key] = 'Введите до 100 символов.';
      else if (value.trim()) result[key] = value.trim();
    } else errors[key] = 'Неизвестное поле фильтра.';
  }
  if (result.from && result.to && String(result.from) >= String(result.to)) errors.to = 'Конец периода должен быть позже начала.';
  return Object.keys(errors).length ? {errors} : {errors, value: result as EventFilters};
}
