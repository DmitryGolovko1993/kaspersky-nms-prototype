import { Button } from '@kaspersky/hexa-ui/button';
import { Status } from '@kaspersky/hexa-ui/status';
import { Table } from '@kaspersky/hexa-ui/table';
import type { TableColumn } from '@kaspersky/hexa-ui/src/table';
import type { Device, EventPage, NmsEvent } from '../shared/types';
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
};

function EventStatus({ value }: { value: string }) {
  return <Status mode={value === 'blocked' || value === 'critical' ? 'critical' : value === 'allowed' ? 'positive' : value === 'high' ? 'high' : value === 'detected' || value === 'medium' ? 'medium' : 'default'} label={label(value)} />;
}

export function EventJournal({ events, devices, loading, page, selectedId, onOpen, onPage }: Props) {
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

  return <div className="event-journal"><Table<NmsEvent>
    rowKey="id" columns={columns} dataSource={events?.items || []} loading={loading}
    rowMode="compact" resizingMode="scroll" scroll={{ x: 1440 }}
    rowClassName={event => event.id === selectedId ? 'ant-table-row-selected event-journal-row' : 'event-journal-row'}
    onRow={event => ({
      'aria-selected': event.id === selectedId,
      onClick: click => {
        if ((click.target as HTMLElement).closest('button,a,input,[role="button"]')) return;
        if (window.getSelection()?.toString()) return;
        onOpen(event.id);
      }
    })}
    pagination={{ current: events?.page || page, pageSize: 50, total: events?.total || 0, isServerPagination: true, onChange: onPage }}
    emptyText="Ничего не найдено. Измените или очистите фильтры."
  /></div>;
}
