import { useRef, useState } from 'react';
import { Alert } from '@kaspersky/hexa-ui/alert';
import { Button } from '@kaspersky/hexa-ui/button';
import { RangePicker } from '@kaspersky/hexa-ui/datepicker';
import { Select } from '@kaspersky/hexa-ui/select';
import { Popover } from '@kaspersky/hexa-ui/popover';
import { Text } from '@kaspersky/hexa-ui/typography';
import { Calendar as CalendarIcon } from '@kaspersky/hexa-ui-icons/16';
import type { Device, EventFilters } from '../shared/types';
import { DEMO_START, DEMO_END } from '../shared/types';
import { validateFilters } from '../shared/validation';
import './filters-hexa.css';

export type DateRange = [Date | null, Date | null] | null;
const LAST_DAY = '2026-11-11T09:00:00.000Z';
let fieldSequence = 0;
const useFieldId = () => useState(() => `hexa-filter-${++fieldSequence}`)[0];

// Hexa Calendar uses local Date values. Wall-clock dates show Moscow time
// independently of the browser's operating-system timezone.
export function calendarDate(utc: string): Date {
  const moscow = new Date(Date.parse(utc) + 3 * 3600_000);
  return new Date(moscow.getUTCFullYear(), moscow.getUTCMonth(), moscow.getUTCDate(), moscow.getUTCHours(), moscow.getUTCMinutes(), moscow.getUTCSeconds());
}
export function utcDate(local: Date | null | undefined): string | undefined {
  if (!local || !Number.isFinite(local.getTime())) return undefined;
  return new Date(Date.UTC(local.getFullYear(),local.getMonth(),local.getDate(),local.getHours(),local.getMinutes(),local.getSeconds()) - 3 * 3600_000).toISOString();
}
export const initialRange = (filters: EventFilters): DateRange => [calendarDate(filters.from || DEMO_START), calendarDate(filters.to || DEMO_END)];
export const displayDate = (value: string) => new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(value));
const compactDate = (value: string) => new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(value));

export function incompatibleFilters(filters:EventFilters):string[] {
  const types = filters.types?.length ? filters.types : ['connection','ips','antivirus','url'];
  const issues: string[] = [];
  if(filters.detection&&!types.some(t=>t==='ips'||t==='antivirus')) issues.push('Название обнаружения применимо только к IPS и антивирусу.');
  if(filters.urlCategories?.length&&!types.includes('url')) issues.push('Категория URL применима только к URL-фильтрации.');
  if(filters.severities?.some(s=>s!=='none')&&!types.some(t=>t==='ips'||t==='antivirus')) issues.push('У выбранных типов событий нет заданного уровня опасности.');
  if(filters.results?.length===1&&filters.results[0]==='allowed'&&!types.some(t=>t==='connection'||t==='url')) issues.push('Результат «Разрешено» неприменим к IPS и антивирусу.');
  if(filters.results?.length===1&&filters.results[0]==='detected'&&!types.some(t=>t==='ips'||t==='antivirus')) issues.push('Результат «Обнаружено» применим только к IPS и антивирусу.');
  return issues;
}

export function AnalyticsContext({filters,devices,onChange}:{filters:EventFilters;devices:Device[];onChange:(patch:EventFilters)=>void}) {
  const id = useFieldId();
  const rangeTrigger = useRef<HTMLSpanElement>(null);
  const [custom,setCustom] = useState(false), [range,setRange] = useState<DateRange>(initialRange(filters)), [error,setError] = useState('');
  const [rangeValid,setRangeValid] = useState(true);
  const from = filters.from || DEMO_START, to = filters.to || DEMO_END;
  const period = from===LAST_DAY&&to===DEMO_END ? 'day' : from===DEMO_START&&to===DEMO_END ? 'week' : 'custom';
  function openRange() { setRange(initialRange(filters)); setRangeValid(true); setError(''); setCustom(true); }
  function closeRange() { setCustom(false); rangeTrigger.current?.querySelector('button')?.focus(); }
  function applyRange() {
    const patch = {from:utcDate(range?.[0]),to:utcDate(range?.[1])};
    const checked = validateFilters(patch);
    if(!rangeValid||!patch.from||!patch.to||!checked.value) { setError('Укажите корректные начало и конец периода. Конец должен быть позже начала.'); return; }
    onChange(patch); closeRange();
  }
  const rangeEditor = <form id={`${id}-range-editor`} className="hexa-period-editor" role="dialog" aria-label="Произвольный период, МСК" onSubmit={event=>{event.preventDefault();applyRange();}} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeRange();}}}>
    <Text type="BTM3">Произвольный период · МСК</Text>
    <RangePicker
      value={range} showTime format="dd.MM.yyyy HH:mm"
      aria-label="Начало и конец периода, МСК"
      onChange={value=>{setRange(value);setError('');}}
      onDateValidationChange={setRangeValid}
      validationStatus={error?'error':undefined}
      getPopupContainer={node=>(node.closest('.hexa-period-popover') as HTMLElement)||document.body}
      style={{width:'100%'}}
    />
    <Text type="BTR4" color="secondary">Начало включается, конец не включается.</Text>
    {error&&<div role="alert"><Alert mode="error">{error}</Alert></div>}
    <div className="hexa-period-actions"><Button size="small" type="submit" mode="primary">Применить</Button><Button size="small" mode="secondary" onClick={closeRange}>Отмена</Button></div>
  </form>;
  return <section className="hexa-analytics-context" aria-label="Контекст аналитики">
    <div className="hexa-context-control"><label htmlFor={`${id}-period`}><Text type="BTR4" color="secondary">Период</Text></label><Select id={`${id}-period`} aria-label="Период аналитики" value={period} options={[{value:'week',label:'Все 7 дней'},{value:'day',label:'Последние 24 часа'},{value:'custom',label:'Произвольный'}]} className="hexa-context-period" usePortal onChange={value=>{if(value==='custom')openRange();else{setCustom(false);onChange({from:value==='day'?LAST_DAY:DEMO_START,to:DEMO_END});}}}/>
      <span ref={rangeTrigger}><Popover content={rangeEditor} visible={custom} onVisibleChange={visible=>{if(visible)openRange();else setCustom(false);}} placement="bottomLeft" trigger="click" width={520} shouldLimitSize={false} overlayClassName="hexa-period-popover" destroyTooltipOnHide><Button id={`${id}-range-trigger`} size="small" mode="tertiary" iconBefore={<CalendarIcon/>} aria-label="Задать произвольный период" aria-haspopup="dialog" aria-expanded={custom} aria-controls={custom?`${id}-range-editor`:undefined}/></Popover></span>
    </div>
    <div className="hexa-context-control"><label htmlFor={`${id}-devices`}><Text type="BTR4" color="secondary">Устройства</Text></label><Select id={`${id}-devices`} aria-label="Устройства NGFW" mode="multiple" showSearch allowClear usePortal value={filters.deviceIds||[]} options={devices.map(d=>({value:d.id,label:d.name}))} placeholder="Все NGFW" maxTagCount={1} className="hexa-context-devices" onChange={value=>onChange({deviceIds:Array.isArray(value)?value:[]})}/></div>
    <Text type="BTR4" color="secondary" className="hexa-context-summary" title={`${displayDate(from)} — ${displayDate(to)} МСК · демонстрационный период`}>{compactDate(from)} — {compactDate(to)} МСК</Text>
  </section>;
}
