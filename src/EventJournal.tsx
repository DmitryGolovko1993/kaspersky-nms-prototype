import { Button } from '@kaspersky/hexa-ui/button';
import { Status } from '@kaspersky/hexa-ui/status';
import { Table } from '@kaspersky/hexa-ui/table';
import type { TableColumn } from '@kaspersky/hexa-ui/src/table';
import type { Device, EventFilters, EventPage, NmsEvent } from '../shared/types';
import { eventCellCondition, type EventCellField } from '../shared/event-cell-filter';
import { IpAddress } from './IpAddress';
import { label, time } from './view-types';
import './event-journal.css';

type Props = {
  events: EventPage | null;
  devices: Device[];
  loading: boolean;
  page: number;
  selectedId?: string;
  onOpen: (id: string) => void;
  onPage: (page: number) => void;
  filters: EventFilters;
  onCellFilter: (event:NmsEvent, cell:EventCellField) => void;
};

function EventStatus({ value }: { value: string }) {
  return <Status mode={value === 'blocked' || value === 'critical' ? 'critical' : value === 'allowed' ? 'positive' : value === 'high' ? 'high' : value === 'detected' || value === 'medium' ? 'medium' : 'default'} label={label(value)} />;
}

export function EventJournal({ events, devices, loading, page, selectedId, onOpen, onPage, filters, onCellFilter }: Props) {
  const [context, setContext] = useState<string|null>(null);
  const origin = useRef<HTMLElement|null>(null);
  const filterKey = JSON.stringify(filters);
  useEffect(()=>{setContext(null);},[events,loading,page,filterKey]);
  useEffect(()=>{
    if(!context)return;
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setContext(null);origin.current?.focus({preventScroll:true});}};
    window.addEventListener('keydown',escape,true);
    return()=>window.removeEventListener('keydown',escape,true);
  },[context]);
  // Original compact 0.4 column order and renderers; only IP cells gain flags.
  const columns: TableColumn<NmsEvent>[] = [
    {
      key: 'timestamp', title: 'Время, МСК', width: 156,
      render: (_, event) => <Button mode="tertiary" size="small" data-event-id={event.id}
        aria-label={`Открыть событие ${event.id}: ${time(event.timestamp)}`}
        aria-controls="nms-event-details" aria-expanded={selectedId === event.id}
        onClick={click => { click.stopPropagation(); onOpen(event.id); }}
      >{time(event.timestamp)}</Button>
    },
    { key: 'deviceId', title: 'Устройство', width: 110, render: (_, event) => devices.find(device => device.id === event.deviceId)?.name || event.deviceId },
    { key: 'type', title: 'Тип', width: 130, render: (_, event) => label(event.type) },
    { key: 'source', title: 'Источник', width: 200, render: (_, event) => <IpAddress address={event.source} port={event.sourcePort} geo={event.sourceGeo} /> },
    { key: 'destination', title: 'Назначение', width: 200, render: (_, event) => <IpAddress address={event.destination} port={event.destinationPort} geo={event.destinationGeo} /> },
    { key: 'application', dataIndex: 'application', title: 'Приложение', width: 112 },
    { key: 'result', title: 'Результат', width: 146, render: (_, event) => <EventStatus value={event.result} /> },
    { key: 'severity', title: 'Опасность', width: 130, render: (_, event) => event.severity ? <EventStatus value={event.severity} /> : '—' },
    {
      key: 'ruleId', title: 'Правило', width: 210,
      render: (_, event) => <Button mode="tertiary" size="small" onClick={click => { click.stopPropagation(); onOpen(event.id); }}>{event.ruleSnapshot.name}</Button>
    }
  ];

  const contextColumns = columns.map(column=>({...column,render:(_:unknown,event:NmsEvent,index:number)=>{
    const cell=column.key as EventCellField;
    const content=column.render ? column.render(_,event,index) : event[cell] as ReactNode;
    const condition=eventCellCondition(event,cell);
    const current=condition.field==='period' ? {from:filters.from,to:filters.to} : filters[condition.field];
    const selected=typeof condition.value==='string'
      ? Array.isArray(current) ? current.includes(condition.value) : current===condition.value
      : JSON.stringify(current)===JSON.stringify(condition.value);
    const replacement=!!current&&!Array.isArray(current)&&!selected;
    const caption=cell==='timestamp' ? `${time(event.timestamp)} · одна секунда`
      : cell==='deviceId' ? devices.find(d=>d.id===event.deviceId)?.name||event.deviceId
      : cell==='ruleId' ? `${event.ruleSnapshot.name} (${event.ruleId})`
      : label(String(condition.value));
    const id=`${event.id}:${cell}`;
    return <Dropdown trigger={['contextMenu']} usePortal visible={context===id} disabled={loading}
      closeOnScroll closeOnWindowBlur popupMaxWidth={420}
      onVisibleChange={visible=>setContext(previous=>visible?id:previous===id?null:previous)}
      overlay={[{key:'filter',children:selected?'Фильтр уже добавлен':replacement?'Заменить фильтр этим значением':'Добавить в фильтр',
        description:`${column.title}: ${caption}`,disabled:selected,
        onClick:info=>{info.domEvent.stopPropagation();setContext(null);onCellFilter(event,cell);}}]}>
      <span className="event-filter-value" tabIndex={0} aria-haspopup="menu" aria-expanded={context===id}
        aria-label={`${column.title}: ${caption}. Контекстное меню фильтра`}
        onContextMenu={click=>{click.stopPropagation();origin.current=click.currentTarget;}}
        onKeyDown={key=>{if(key.key==='ContextMenu'||(key.shiftKey&&key.key==='F10')){key.preventDefault();key.stopPropagation();const rect=key.currentTarget.getBoundingClientRect();key.currentTarget.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:rect.left+8,clientY:rect.bottom}));}}}
      >{content as ReactNode}</span>
    </Dropdown>;
  }}));
  return <div className="event-journal"><Table<NmsEvent>
    rowKey="id" columns={contextColumns} dataSource={events?.items || []} loading={loading}
    rowMode="compact" resizingMode="scroll" scroll={{ x: 1440 }}
    rowClassName={event => event.id === selectedId ? 'ant-table-row-selected event-journal-row' : 'event-journal-row'}
    onRow={event => ({
      'aria-selected': event.id === selectedId,
      onClick: click => {
        if ((click.target as HTMLElement).closest('button,a,input,[role="button"],[role="menu"],.ant-dropdown')) return;
        if (window.getSelection()?.toString()) return;
        onOpen(event.id);
      }
    })}
    pagination={{ current: events?.page || page, pageSize: 50, total: events?.total || 0, isServerPagination: true, onChange: onPage }}
    emptyText="Ничего не найдено. Измените или очистите фильтры."
  /></div>;
}
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dropdown } from '@kaspersky/hexa-ui/dropdown';
