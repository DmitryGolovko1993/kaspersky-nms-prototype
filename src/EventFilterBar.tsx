import { useEffect, useRef, useState } from 'react';
import { Alert } from '@kaspersky/hexa-ui/alert';
import { Button } from '@kaspersky/hexa-ui/button';
import { RangePicker } from '@kaspersky/hexa-ui/datepicker';
import { Textbox } from '@kaspersky/hexa-ui/input';
import { Popover } from '@kaspersky/hexa-ui/popover';
import { Select } from '@kaspersky/hexa-ui/select';
import { Tag } from '@kaspersky/hexa-ui/tag';
import { Tooltip } from '@kaspersky/hexa-ui/tooltip';
import { Text } from '@kaspersky/hexa-ui/typography';
import { Filter } from '@kaspersky/hexa-ui-icons/16';
import type { Device, EventFilters, Rule } from '../shared/types';
import { activeFilterFields, applyFilterField, removeFilterField, resetEventFilters, type FilterField } from '../shared/filter-controls';
import { calendarDate, utcDate, initialRange, displayDate, type DateRange } from './Filters';
import { label } from './view-types';
import { EventSearch } from './EventSearch';
import './event-filters.css';

type Props = {
  filters: EventFilters;
  base: EventFilters;
  devices: Device[];
  rules: Rule[];
  onChange: (filters: EventFilters) => void;
  runId: string;
  searchResetToken: number;
  onSearchChange: (query: string) => void;
  onSearchReset: () => void;
};
const fieldNames: Record<FilterField, string> = {
  types: 'Тип события', source: 'Источник', destination: 'Назначение',
  applications: 'Приложение', results: 'Результат', severities: 'Опасность',
  ruleIds: 'Правило', detection: 'Обнаружение', urlCategories: 'Категория URL',
  period: 'Период событий', deviceIds: 'Устройство'
};
const fields = Object.keys(fieldNames) as FilterField[];
const arrayFields: FilterField[] = ['types', 'applications', 'results', 'severities', 'ruleIds', 'urlCategories', 'deviceIds'];
const freeFields: FilterField[] = ['applications', 'urlCategories'];
const option = (value: string) => ({ value, label: label(value) });
// Keep dropdowns inside the outer popup, outside its scrollable inner content.
const popupContainer = (node: HTMLElement) => (node.closest('.event-filter-overlay') as HTMLElement) || document.body;

export function EventFilterBar({ filters, base, devices, rules, onChange, runId, searchResetToken, onSearchChange, onSearchReset }: Props) {
  const [hasSearchDraft, setHasSearchDraft] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FilterField | null>(null);
  const [field, setField] = useState<FilterField>('types');
  const [value, setValue] = useState('');
  const [values, setValues] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<DateRange>(initialRange(filters));
  const [rangeValid, setRangeValid] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const filterKey = JSON.stringify(filters);
  const active = activeFilterFields(filters, base);
  const multiple = arrayFields.includes(field), free = freeFields.includes(field);

  useEffect(() => { setOpen(false); }, [filterKey]);
  function close(restore = false) {
    setOpen(false);
    if (restore) requestAnimationFrame(() => {
      const target = returnFocus.current;
      if (target?.isConnected) target.focus({ preventScroll: true });
      else rootRef.current?.querySelector<HTMLButtonElement>('[data-add-event-filter]')?.focus({ preventScroll: true });
    });
  }
  function loadField(next: FilterField) {
    setField(next); setErrors({}); setSearch(''); setRangeValid(true);
    const current = next === 'period' ? undefined : filters[next];
    setValue(typeof current === 'string' ? current : '');
    setValues(Array.isArray(current) ? [...current] : []);
    // A missing bound is shown as missing rather than silently replacing it.
    setRange([filters.from ? calendarDate(filters.from) : null, filters.to ? calendarDate(filters.to) : null]);
  }
  function edit(next: FilterField, target: HTMLElement) {
    returnFocus.current = target; setEditing(next); loadField(next); setOpen(true);
  }
  function add() {
    returnFocus.current = rootRef.current?.querySelector<HTMLButtonElement>('[data-add-event-filter]') || null;
    setEditing(null); loadField(fields.find(item => !active.includes(item)) || 'types'); setOpen(true);
  }
  function apply() {
    if (field === 'period' && !rangeValid) { setErrors({ period: 'Укажите корректные начало и конец периода.' }); return; }
    const submitted = field === 'period' ? { from: utcDate(range?.[0]), to: utcDate(range?.[1]) }
      : multiple ? [...values, ...(free ? search.split(',').map(item => item.trim()).filter(Boolean) : [])] : value;
    const result = applyFilterField(filters, field, submitted);
    if (!result.value) { setErrors(result.errors); return; }
    close(true); onChange(result.value);
  }
  function displayValue(key: FilterField): string {
    if (key === 'period') return `${filters.from ? displayDate(filters.from) : 'Без начала'} — ${filters.to ? displayDate(filters.to) : 'Без конца'} МСК`;
    const current = filters[key];
    if (Array.isArray(current)) {
      if (!current.length) return 'Все';
      return current.map(item => key === 'deviceIds' ? devices.find(device => device.id === item)?.name || item : key === 'ruleIds' ? rules.find(rule => rule.id === item)?.name || item : label(item)).join(', ');
    }
    return String(current || 'Все');
  }
  const options = field === 'types' ? ['connection', 'ips', 'antivirus', 'url'].map(option)
    : field === 'results' ? ['allowed', 'blocked', 'detected'].map(option)
    : field === 'severities' ? ['critical', 'high', 'medium', 'low', 'none'].map(option)
    : field === 'deviceIds' ? devices.map(device => ({ value: device.id, label: device.name }))
    : field === 'ruleIds' ? rules.map(rule => ({ value: rule.id, label: `${rule.id} · ${rule.name}` }))
    : field === 'applications' ? Array.from(new Set(['HTTPS', 'DNS', ...values])).map(option)
    : field === 'urlCategories' ? Array.from(new Set(['Демо-категория: развлечения', 'Демо-категория: облачные сервисы', 'Демо-категория: неизвестные сайты', ...values])).map(option) : [];
  const operator = field === 'period' ? 'между · время МСК' : field === 'detection' ? 'содержит текст'
    : field === 'source' || field === 'destination' ? 'равен адресу или входит в подсеть' : 'равно одному из значений';
  const content = <form className="event-filter-popover" role="dialog" aria-label={editing ? 'Изменить условие' : 'Добавить условие'}
    onSubmit={event => { event.preventDefault(); apply(); }}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(true); } }}>
    <Text type="BTM3">{editing ? 'Изменить фильтр' : 'Добавить фильтр'}</Text>
    <Select aria-label="Поле фильтра" value={field} disabled={!!editing} showSearch getPopupContainer={popupContainer}
      options={fields.map(key => ({ value: key, label: fieldNames[key] }))} onChange={next => loadField(next as FilterField)} />
    <Text type="BTR4" color="secondary">{operator}</Text>
    {field === 'period' ? <RangePicker value={range} onChange={setRange} onDateValidationChange={setRangeValid} autoFocus showTime format="dd.MM.yyyy HH:mm:ss" aria-label="Период событий, МСК"
      validationStatus={Object.keys(errors).length ? 'error' : undefined} getPopupContainer={popupContainer} />
      : multiple ? <Select key={field} aria-label={`Значение: ${fieldNames[field]}`} mode={free ? 'tags' : 'multiple'} showSearch getPopupContainer={popupContainer} autoFocus allowClear tokenSeparators={free ? [','] : undefined}
        options={options} value={values} maxTagCount={3} placeholder={free ? 'Выберите или введите значение' : 'Выберите значения'}
        searchValue={search} onSearch={setSearch} onChange={next => { setValues(Array.isArray(next) ? next.map(String) : []); setSearch(''); }}
        validationStatus={Object.keys(errors).length ? 'error' : undefined} />
      : <Textbox key={field} aria-label={`Значение: ${fieldNames[field]}`} autoFocus value={value} onChange={setValue}
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close(true); } }}
        placeholder={field === 'source' ? '10.20.1.10 или 10.20.1.0/24' : field === 'destination' ? '192.0.2.1 или 192.0.2.0/24' : 'Часть названия обнаружения'}
        validationStatus={Object.keys(errors).length ? 'error' : undefined} />}
    {multiple && <Text type="BTR4" color="secondary">Несколько значений объединяются через «ИЛИ».{free ? ' Новое значение можно добавить клавишей Enter.' : ''}</Text>}
    {field === 'period' && <Text type="BTR4" color="secondary">Начало включается, конец не включается.</Text>}
    {!!Object.keys(errors).length && <Alert mode="error"><div>{Object.values(errors).map(message => <div key={message}>{message}</div>)}</div></Alert>}
    <div className="event-filter-popover-actions"><Button type="submit" size="small">Применить</Button><Button size="small" mode="secondary" onClick={() => close(true)}>Отмена</Button></div>
  </form>;

  return <div className="event-filter-bar" ref={rootRef} role="region" aria-label="Фильтры событий">
    <EventSearch filters={filters} runId={runId} resetToken={searchResetToken} onChange={onSearchChange} onDraftChange={setHasSearchDraft}/>
    <div className="event-filter-tokens">
      {active.length > 1 && <Tooltip text="Все условия должны выполняться одновременно (И). Значения внутри одного условия объединяются через ИЛИ."><Text type="BTR4" color="secondary">И</Text></Tooltip>}
      {active.map(key => <Tag key={key} mode="neutral" size="medium" outlined interactive closable
        label={`${fieldNames[key]}: ${displayValue(key)}`} truncation={{ maxChars: 48 }}
        aria-label={`Изменить фильтр: ${fieldNames[key]}: ${displayValue(key)}`}
        onClick={event => edit(key, event.currentTarget)}
        onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); edit(key, event.currentTarget); } }}
        onClose={event => { event?.stopPropagation(); event?.preventDefault(); returnFocus.current = null; close(true); onChange(removeFilterField(filters, key, base)); }} />)}
      {!active.length && <Text type="BTR4" color="secondary">Без дополнительных условий</Text>}
      <Popover trigger="click" visible={open} onVisibleChange={visible => { if (visible) { if (!open) add(); } else close(); }}
        content={content} placement="bottomLeft" width={440} shouldLimitSize={false} overlayClassName="event-filter-overlay" destroyTooltipOnHide>
        <Button data-add-event-filter mode="tertiary" size="small" iconBefore={<Filter />} aria-haspopup="dialog" aria-expanded={open}>Добавить фильтр</Button>
      </Popover>
    </div>
    {(!!active.length || !!filters.endpointSearch || hasSearchDraft) && <Button mode="tertiary" size="small" onClick={() => { close(); onSearchReset(); onChange(resetEventFilters(base)); }}>Сбросить</Button>}
  </div>;
}
