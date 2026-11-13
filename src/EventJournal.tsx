import type { ReactNode } from 'react';
import { Button } from '@kaspersky/hexa-ui/button';
import { Status } from '@kaspersky/hexa-ui/status';
import { Table } from '@kaspersky/hexa-ui/table';
import { Text } from '@kaspersky/hexa-ui/typography';
import { Tooltip } from '@kaspersky/hexa-ui/tooltip';
import type { TableColumn } from '@kaspersky/hexa-ui/src/table';
import type { Device, EventPage, NmsEvent } from '../shared/types';
import { label } from './view-types';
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

function Cell({ primary, secondary, mono = false }: { primary: ReactNode; secondary?: ReactNode; mono?: boolean }) {
  return <div className="event-cell">
    <div className={`event-cell-primary${mono ? ' event-cell-mono' : ''}`}>{primary}</div>
    {secondary && <Text type="BTR4" color="secondary" className="event-cell-secondary">{secondary}</Text>}
  </div>;
}

function FullValue({ value }: { value: string }) {
  return <Tooltip text={value} placement="topLeft"><span className="event-cell-ellipsis">{value}</span></Tooltip>;
}

const clock = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const date = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric' });

export function EventJournal({ events, devices, loading, page, selectedId, onOpen, onPage }: Props) {
  const columns: TableColumn<NmsEvent>[] = [
    {
      key: 'timestamp', title: 'Время, МСК', width: 116,
      render: (_, event) => <Cell mono primary={clock.format(new Date(event.timestamp))} secondary={date.format(new Date(event.timestamp))} />
    },
    {
      key: 'event', title: 'Событие', width: 286,
      render: (_, event) => {
        const title = event.detection || (event.type === 'url' ? event.url : undefined) || (event.type === 'connection' ? 'Сетевое соединение' : label(event.type));
        const context = event.type === 'antivirus' ? event.fileName : event.type === 'url' ? event.url : event.signatureId;
        return <div className="event-cell event-summary-cell">
          <Tooltip text={title} placement="topLeft"><Button
            mode="tertiary" size="small" className="event-summary-button"
            data-event-id={event.id} aria-label={`Открыть событие ${event.id}: ${title}`}
            aria-controls="nms-event-details" aria-expanded={selectedId === event.id}
            onClick={click => { click.stopPropagation(); onOpen(event.id); }}
          >{title}</Button></Tooltip>
          <Text type="BTR4" color="secondary" className="event-cell-secondary"><FullValue value={`${label(event.type)}${context ? ` · ${context}` : ''}`} /></Text>
        </div>;
      }
    },
    {
      key: 'severity', title: 'Опасность', width: 144,
      render: (_, event) => event.severity ? <Status mode={event.severity === 'critical' ? 'critical' : event.severity === 'high' ? 'high' : event.severity === 'medium' ? 'medium' : 'low'} label={label(event.severity)} /> : <Text type="BTR4" color="secondary">Не указана</Text>
    },
    {
      key: 'source', title: 'Источник', width: 166,
      render: (_, event) => <Cell mono primary={event.source} secondary={`Порт ${event.sourcePort}`} />
    },
    {
      key: 'destination', title: 'Назначение', width: 166,
      render: (_, event) => <Cell mono primary={event.destination} secondary={`Порт ${event.destinationPort}`} />
    },
    {
      key: 'application', title: 'Приложение / сервис', width: 156,
      render: (_, event) => <Cell primary={<FullValue value={event.application} />} secondary={`${event.protocol} / ${event.destinationPort}`} />
    },
    {
      key: 'result', title: 'Результат', width: 174,
      render: (_, event) => <Cell
        primary={<Status mode={event.result === 'blocked' ? 'critical' : event.result === 'allowed' ? 'positive' : 'medium'} label={label(event.result)} />}
        secondary={event.mechanism === 'none' ? 'Без срабатывания защиты' : label(event.mechanism)}
      />
    },
    {
      key: 'rule', title: 'Правило на момент события', width: 254,
      render: (_, event) => <Cell primary={<FullValue value={event.ruleSnapshot.name} />} secondary={<FullValue value={`${event.ruleId} · v${event.policyVersion} · ${label(event.ruleSnapshot.action)}`} />} />
    },
    {
      key: 'device', title: 'Устройство', width: 132,
      render: (_, event) => <Cell primary={devices.find(device => device.id === event.deviceId)?.name || event.deviceId} secondary={event.deviceId} />
    }
  ];

  return <div className="event-journal">
    <div className="event-journal-hint"><Text type="BTR4" color="secondary">Выберите строку, чтобы открыть сведения справа. Адреса и другие значения можно выделить и скопировать.</Text></div>
    <Table<NmsEvent>
      rowKey="id" columns={columns} dataSource={events?.items || []} loading={loading}
      rowMode="compact" resizingMode="scroll" scroll={{ x: 1594, y: 'max(320px, calc(100vh - 420px))' }}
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
    />
  </div>;
}
