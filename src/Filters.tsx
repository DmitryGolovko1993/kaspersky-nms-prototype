import { useState } from 'react';
import { Alert } from '@kaspersky/hexa-ui/alert';
import { Button } from '@kaspersky/hexa-ui/button';
import { RangePicker } from '@kaspersky/hexa-ui/datepicker';
import { Select } from '@kaspersky/hexa-ui/select';
import { Textbox } from '@kaspersky/hexa-ui/input';
import type { Device, EventFilters, EventType, EventResult, Severity, Rule } from '../shared/types';
import { DEMO_START, DEMO_END } from '../shared/types';
import { validateFilters } from '../shared/validation';
import './filters-hexa.css';

type Option = { value: string; label: string };
type DateRange = [Date | null, Date | null] | null;
const typeOptions: Option[] = [{ value:'connection',label:'Соединение' },{ value:'ips',label:'IPS' },{ value:'antivirus',label:'Антивирус' },{ value:'url',label:'URL-фильтрация' }];
const resultOptions: Option[] = [{ value:'allowed',label:'Разрешено' },{ value:'blocked',label:'Заблокировано' },{ value:'detected',label:'Обнаружено' }];
const severityOptions: Option[] = [{ value:'critical',label:'Критическая' },{ value:'high',label:'Высокая' },{ value:'medium',label:'Средняя' },{ value:'low',label:'Низкая' },{ value:'none',label:'Опасность не указана' }];
const LAST_DAY = '2026-11-11T09:00:00.000Z';
let fieldSequence = 0;
const useFieldId = () => useState(() => `hexa-filter-${++fieldSequence}`)[0];

// Hexa Calendar uses local Date values. Wall-clock dates show Moscow time
// independently of the browser's operating-system timezone.
function calendarDate(utc: string): Date {
  const moscow = new Date(Date.parse(utc) + 3 * 3600_000);
  return new Date(moscow.getUTCFullYear(), moscow.getUTCMonth(), moscow.getUTCDate(), moscow.getUTCHours(), moscow.getUTCMinutes(), moscow.getUTCSeconds());
}
function utcDate(local: Date | null | undefined): string | undefined {
  if (!local || !Number.isFinite(local.getTime())) return undefined;
  return new Date(Date.UTC(local.getFullYear(),local.getMonth(),local.getDate(),local.getHours(),local.getMinutes(),local.getSeconds()) - 3 * 3600_000).toISOString();
}
const initialRange = (filters: EventFilters): DateRange => [calendarDate(filters.from || DEMO_START), calendarDate(filters.to || DEMO_END)];
const displayDate = (value: string) => new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(value));

export function MultiPicker({title,options,values,onChange,all='Все значения'}:{title:string;options:Option[];values?:string[];onChange:(values:string[])=>void;all?:string}) {
  const id = useFieldId();
  return <div className="hexa-filter-field"><label htmlFor={id}>{title}</label><Select id={id} mode="multiple" showSearch allowClear value={values || []} options={options} placeholder={all} maxTagCount={2} style={{width:'100%'}} onChange={value=>onChange(Array.isArray(value) ? value : [])}/></div>;
}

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
  const [custom,setCustom] = useState(false), [range,setRange] = useState<DateRange>(initialRange(filters)), [error,setError] = useState('');
  const period = filters.from===LAST_DAY&&filters.to===DEMO_END ? 'day' : filters.from===DEMO_START&&filters.to===DEMO_END ? 'week' : 'custom';
  function openRange() { setRange(initialRange(filters)); setError(''); setCustom(true); }
  function applyRange() {
    const patch = {from:utcDate(range?.[0]),to:utcDate(range?.[1])};
    const checked = validateFilters(patch);
    if(!patch.from||!patch.to||!checked.value) { setError('Укажите начало и конец периода. Конец должен быть позже начала.'); return; }
    onChange(patch); setCustom(false);
  }
  return <section className="hexa-analytics-context" aria-label="Контекст аналитики">
    <div className="hexa-context-fields"><div className="hexa-filter-field"><label htmlFor={id}>Период аналитики</label><Select id={id} value={period} options={[{value:'week',label:'Все 7 дней · 5–12 ноября'},{value:'day',label:'Последние 24 часа'},{value:'custom',label:'Произвольный период'}]} style={{width:'100%'}} onChange={value=>{if(value==='custom')openRange();else{setCustom(false);onChange({from:value==='day'?LAST_DAY:DEMO_START,to:DEMO_END});}}}/></div>
    <MultiPicker title="Устройства NGFW" all="Все NGFW · 3 устройства" options={devices.map(d=>({value:d.id,label:d.name}))} values={filters.deviceIds} onChange={deviceIds=>onChange({deviceIds})}/>
    <div className="hexa-context-caption"><span>Демонстрационный период</span><strong>12 ноября 2026, 12:00 МСК</strong></div></div>
    {period==='custom'&&!custom&&<div className="hexa-range-summary"><span>{displayDate(filters.from||DEMO_START)} — {displayDate(filters.to||DEMO_END)} МСК</span><Button mode="tertiary" onClick={openRange}>Изменить период</Button></div>}
    {custom&&<form className="hexa-custom-period" onSubmit={event=>{event.preventDefault();applyRange();}}><div className="hexa-filter-field"><label>Произвольный период, МСК</label><RangePicker value={range} showTime format="dd.MM.yyyy HH:mm" onChange={setRange} validationStatus={error?'error':undefined} style={{width:'100%'}}/><small>Начало включается, конец не включается.</small></div><div className="hexa-form-actions"><Button type="submit" mode="primary">Применить период</Button><Button mode="secondary" onClick={()=>setCustom(false)}>Отмена</Button></div>{error&&<div className="hexa-full-width"><Alert mode="error">{error}</Alert></div>}</form>}
  </section>;
}

export function FilterEditor({initial,rules,onApply,onClose}:{initial:EventFilters;rules:Rule[];onApply:(filters:EventFilters)=>void;onClose:()=>void}) {
  const prefix = useFieldId();
  const [draft,setDraft] = useState(initial), [errors,setErrors] = useState<Record<string,string>>({});
  const [apps,setApps] = useState(initial.applications?.join(', ')||''), [categories,setCategories] = useState(initial.urlCategories?.join(', ')||'');
  const [range,setRange] = useState<DateRange>(initialRange(initial));
  const warnings = incompatibleFilters({...draft,urlCategories:categories.split(',').map(x=>x.trim()).filter(Boolean)});
  const update = (patch: EventFilters) => setDraft({...draft,...patch});
  return <form className="hexa-filter-editor" onSubmit={event=>{
    event.preventDefault();
    const filters = {...draft,from:utcDate(range?.[0]),to:utcDate(range?.[1]),applications:apps.split(',').map(s=>s.trim()).filter(Boolean),urlCategories:categories.split(',').map(s=>s.trim()).filter(Boolean)};
    if(!filters.from||!filters.to) {setErrors({period:'Укажите начало и конец периода.'});return;}
    const checked = validateFilters(filters);
    if(!checked.value) {setErrors(checked.errors);return;}
    onApply(checked.value);
  }}>
    <div className="hexa-full-width"><Alert mode="info">Разные поля объединяются через «И». Несколько значений одного поля — через «ИЛИ».</Alert></div>
    <MultiPicker title="Тип события" options={typeOptions} values={draft.types} onChange={v=>update({types:v as EventType[]})}/>
    <MultiPicker title="Результат" options={resultOptions} values={draft.results} onChange={v=>update({results:v as EventResult[]})}/>
    <MultiPicker title="Опасность" options={severityOptions} values={draft.severities} onChange={v=>update({severities:v as (Severity|'none')[]})}/>
    <div className="hexa-filter-field"><label htmlFor={`${prefix}-source`}>Источник IPv4 / подсеть</label><Textbox id={`${prefix}-source`} value={draft.source||''} placeholder="Например, 10.20.1.0/24" validationStatus={errors.source?'error':undefined} onChange={source=>update({source})}/></div>
    <div className="hexa-filter-field"><label htmlFor={`${prefix}-destination`}>Назначение IPv4 / подсеть</label><Textbox id={`${prefix}-destination`} value={draft.destination||''} placeholder="Любое назначение" validationStatus={errors.destination?'error':undefined} onChange={destination=>update({destination})}/></div>
    <div className="hexa-filter-field"><label htmlFor={`${prefix}-apps`}>Приложения · через запятую</label><Textbox id={`${prefix}-apps`} value={apps} placeholder="HTTPS, DNS" onChange={setApps}/></div>
    <MultiPicker title="Связанное правило" options={rules.map(r=>({value:r.id,label:`${r.id} · ${r.name}`}))} values={draft.ruleIds} onChange={ruleIds=>update({ruleIds})}/>
    <div className="hexa-filter-field"><label htmlFor={`${prefix}-detection`}>Название обнаружения</label><Textbox id={`${prefix}-detection`} value={draft.detection||''} placeholder="Часть названия · IPS / антивирус" onChange={detection=>update({detection})}/></div>
    <div className="hexa-filter-field"><label htmlFor={`${prefix}-category`}>Категории URL · через запятую</label><Textbox id={`${prefix}-category`} value={categories} placeholder="Точные названия категорий" onChange={setCategories}/></div>
    <div className="hexa-filter-field hexa-full-width"><label>Период событий, МСК</label><RangePicker value={range} showTime format="dd.MM.yyyy HH:mm" onChange={setRange} validationStatus={errors.period||errors.from||errors.to?'error':undefined} style={{width:'100%',maxWidth:560}}/><small>Начало включается, конец не включается. Устройства задаются в общем контексте аналитики.</small></div>
    {warnings.length>0&&<div className="hexa-full-width"><Alert mode="warning"><div>{warnings.map(w=><p key={w}>{w}</p>)}<p>При этой комбинации выдача может быть пустой. Условия не изменяются автоматически.</p></div></Alert></div>}
    {Object.keys(errors).length>0&&<div className="hexa-full-width"><Alert mode="error"><div>{Object.entries(errors).map(([field,message])=><p key={field}>{message}</p>)}</div></Alert></div>}
    <div className="hexa-form-actions hexa-full-width"><Button type="submit" mode="primary">Применить фильтры</Button><Button mode="secondary" onClick={onClose}>Закрыть</Button></div>
  </form>;
}
