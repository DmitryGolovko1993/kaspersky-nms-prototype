import { useState } from 'react';
import type { Device, EventFilters, EventType, EventResult, Severity, Rule } from '../shared/types';
import { DEMO_START, DEMO_END } from '../shared/types';
import { validateFilters } from '../shared/validation';

type Option={value:string;label:string};
const typeOptions:Option[]=[{value:'connection',label:'Соединение'},{value:'ips',label:'IPS'},{value:'antivirus',label:'Антивирус'},{value:'url',label:'URL-фильтрация'}];
const resultOptions:Option[]=[{value:'allowed',label:'Разрешено'},{value:'blocked',label:'Заблокировано'},{value:'detected',label:'Обнаружено'}];
const severityOptions:Option[]=[{value:'critical',label:'Критическая'},{value:'high',label:'Высокая'},{value:'medium',label:'Средняя'},{value:'low',label:'Низкая'},{value:'none',label:'Опасность не указана'}];
const toLocal=(value:string)=>new Date(Date.parse(value)+3*3600_000).toISOString().slice(0,16);
const toUtc=(value:string)=>value?new Date(`${value}:00+03:00`).toISOString():undefined;
const LAST_DAY='2026-11-11T09:00:00.000Z';

export function MultiPicker({title,options,values,onChange,all='Все значения'}:{title:string;options:Option[];values?:string[];onChange:(values:string[])=>void;all?:string}){
  const selected=values||[];
  const summary=selected.length?selected.map(v=>options.find(o=>o.value===v)?.label||v).join(', '):all;
  return <details className="multi-picker"><summary aria-label={`${title}: ${summary}`} title={summary}>{summary}<span>⌄</span></summary><div className="multi-menu"><strong>{title}</strong><button type="button" className="text-button" onClick={()=>onChange([])}>{all}</button>{options.map(option=><label key={option.value}><input type="checkbox" checked={selected.includes(option.value)} onChange={e=>onChange(e.target.checked?[...selected,option.value]:selected.filter(value=>value!==option.value))}/><span>{option.label}</span></label>)}</div></details>;
}
export function incompatibleFilters(filters:EventFilters):string[]{
  const types=filters.types?.length?filters.types:['connection','ips','antivirus','url'];
  const issues:string[]=[];
  if(filters.detection&&!types.some(t=>t==='ips'||t==='antivirus'))issues.push('Название обнаружения применимо только к IPS и антивирусу.');
  if(filters.urlCategories?.length&&!types.includes('url'))issues.push('Категория URL применима только к URL-фильтрации.');
  if(filters.severities?.some(s=>s!=='none')&&!types.some(t=>t==='ips'||t==='antivirus'))issues.push('У выбранных типов событий нет заданного уровня опасности.');
  if(filters.results?.length===1&&filters.results[0]==='allowed'&&!types.some(t=>t==='connection'||t==='url'))issues.push('Результат «Разрешено» неприменим к IPS и антивирусу.');
  if(filters.results?.length===1&&filters.results[0]==='detected'&&!types.some(t=>t==='ips'||t==='antivirus'))issues.push('Результат «Обнаружено» применим только к IPS и антивирусу.');
  return issues;
}

export function AnalyticsContext({filters,devices,onChange}:{filters:EventFilters;devices:Device[];onChange:(patch:EventFilters)=>void}){
  const [custom,setCustom]=useState(false),[start,setStart]=useState(''),[end,setEnd]=useState(''),[error,setError]=useState('');
  const period=filters.from===LAST_DAY&&filters.to===DEMO_END?'day':filters.from===DEMO_START&&filters.to===DEMO_END?'week':'custom';
  function openRange(){setStart(toLocal(filters.from||DEMO_START));setEnd(toLocal(filters.to||DEMO_END));setError('');setCustom(true);}
  return <div className="context-bar"><div className="context-label"><span>Контекст аналитики</span></div><label><span className="sr-only">Период</span><select aria-label="Период" value={period} onChange={e=>{if(e.target.value==='custom')openRange();else{setCustom(false);onChange({from:e.target.value==='day'?LAST_DAY:DEMO_START,to:DEMO_END});}}}><option value="week">Все 7 дней · 5–12 ноября</option><option value="day">Последние 24 часа</option><option value="custom">Произвольный период</option></select></label>{period==='custom'&&<button className="text-button" onClick={openRange}>Изменить период</button>}<span className="context-divider"/><MultiPicker title="Устройства NGFW" all="Все NGFW · 3 устройства" options={devices.map(d=>({value:d.id,label:d.name}))} values={filters.deviceIds} onChange={deviceIds=>onChange({deviceIds})}/><span className="context-time">Демовремя: 12.11.2026, 12:00 МСК</span>
  {(custom||period==='custom')&&<div className="period-caption">Период МСК: {toLocal(filters.from||DEMO_START).replace('T',' ')} ≤ время &lt; {toLocal(filters.to||DEMO_END).replace('T',' ')}</div>}
  {custom&&<form className="custom-period" onSubmit={e=>{e.preventDefault();try{const patch={from:toUtc(start),to:toUtc(end)};const check=validateFilters(patch);if(!start||!end||!check.value){setError('Укажите начало и конец; конец должен быть позже начала.');return;}onChange(patch);setCustom(false);}catch{setError('Укажите корректный период.');}}}><label>С, МСК · включительно<input type="datetime-local" required value={start} onChange={e=>setStart(e.target.value)}/></label><label>До, МСК · не включая<input type="datetime-local" required value={end} onChange={e=>setEnd(e.target.value)}/></label><button className="button primary" type="submit">Применить период</button><button className="button secondary" type="button" onClick={()=>setCustom(false)}>Отмена</button>{error&&<p role="alert">{error}</p>}</form>}
  </div>;
}

export function FilterEditor({initial,rules,onApply,onClose}:{initial:EventFilters;rules:Rule[];onApply:(filters:EventFilters)=>void;onClose:()=>void}){
  const [draft,setDraft]=useState(initial),[errors,setErrors]=useState<Record<string,string>>({});
  const [apps,setApps]=useState(initial.applications?.join(', ')||''),[categories,setCategories]=useState(initial.urlCategories?.join(', ')||'');
  const [from,setFrom]=useState(toLocal(initial.from||DEMO_START)),[to,setTo]=useState(toLocal(initial.to||DEMO_END));
  const warnings=incompatibleFilters({...draft,urlCategories:categories.split(',').map(x=>x.trim()).filter(Boolean)});
  const update=(patch:EventFilters)=>setDraft({...draft,...patch});
  return <form className="filter-form" onSubmit={e=>{e.preventDefault();try{const filters={...draft,from:toUtc(from),to:toUtc(to),applications:apps.split(',').map(s=>s.trim()).filter(Boolean),urlCategories:categories.split(',').map(s=>s.trim()).filter(Boolean)};const validation=validateFilters(filters);if(!validation.value){setErrors(validation.errors);return;}onApply(validation.value);}catch{setErrors({period:'Укажите корректный период.'});}}}>
    <div className="filter-form-intro">Разные поля объединяются через «И». Значения одного поля — через «ИЛИ».</div>
    <div className="picker-field"><span>Тип события</span><MultiPicker title="Тип события" options={typeOptions} values={draft.types} onChange={v=>update({types:v as EventType[]})}/></div>
    <div className="picker-field"><span>Результат</span><MultiPicker title="Результат" options={resultOptions} values={draft.results} onChange={v=>update({results:v as EventResult[]})}/></div>
    <div className="picker-field"><span>Опасность</span><MultiPicker title="Опасность" options={severityOptions} values={draft.severities} onChange={v=>update({severities:v as (Severity|'none')[]})}/></div>
    <label>Источник IPv4 / подсеть<input value={draft.source||''} placeholder="Например, 10.20.1.0/24" onChange={e=>update({source:e.target.value})}/></label>
    <label>Назначение IPv4 / подсеть<input value={draft.destination||''} placeholder="Любое назначение" onChange={e=>update({destination:e.target.value})}/></label>
    <label>Приложения · через запятую<input value={apps} placeholder="HTTPS, DNS" onChange={e=>setApps(e.target.value)}/></label>
    <div className="picker-field"><span>Связанное правило</span><MultiPicker title="Правила" options={rules.map(r=>({value:r.id,label:`${r.id} · ${r.name}`}))} values={draft.ruleIds} onChange={v=>update({ruleIds:v})}/></div>
    <label>Название обнаружения<input value={draft.detection||''} placeholder="Часть названия · IPS / антивирус" onChange={e=>update({detection:e.target.value})}/></label>
    <label>Категории URL · через запятую<input value={categories} placeholder="Точные названия категорий" onChange={e=>setCategories(e.target.value)}/></label>
    <label>С, МСК · включительно<input type="datetime-local" required value={from} onChange={e=>setFrom(e.target.value)}/></label><label>До, МСК · не включая<input type="datetime-local" required value={to} onChange={e=>setTo(e.target.value)}/></label>
    {warnings.length>0&&<div className="notice warning filter-form-wide" role="status">{warnings.map(w=><p key={w}>{w}</p>)}<p>При этой комбинации выдача может быть пустой. Условия не будут изменены автоматически.</p></div>}
    {!!Object.keys(errors).length&&<div className="error-box filter-form-wide" role="alert">{Object.entries(errors).map(([field,message])=><p key={field}>{message}</p>)}</div>}
    <div className="filter-form-actions"><button type="submit" className="button primary">Применить фильтры</button><button type="button" className="button secondary" onClick={onClose}>Закрыть</button></div>
  </form>;
}
