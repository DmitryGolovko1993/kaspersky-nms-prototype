import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert } from '@kaspersky/hexa-ui/alert';
import { Button } from '@kaspersky/hexa-ui/button';
import { Sidebar } from '@kaspersky/hexa-ui/sidebar';
import { Status } from '@kaspersky/hexa-ui/status';
import { Tabs } from '@kaspersky/hexa-ui/tabs';
import { Heading, Text } from '@kaspersky/hexa-ui/typography';
import type { Device, NmsEvent, Rule } from '../shared/types';
import { label } from './view-types';
import { IpAddress } from './IpAddress';
import './event-details.css';

export interface EventDetailsProps {
  event: NmsEvent | null;
  devices: Device[];
  currentRule: Rule | undefined;
  policyVersion: number;
  onClose: () => void;
  onOpenRule: (rule: Rule) => void;
}

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit'
});
const ruleFields: (keyof Rule)[] = ['id', 'name', 'position', 'source', 'destination', 'protocol', 'port', 'action'];

function Result({ value }: { value: NmsEvent['result'] }) {
  return <Status mode={value === 'blocked' ? 'critical' : value === 'allowed' ? 'positive' : 'medium'} label={label(value)} />;
}

function RuleAction({ value }: { value: Rule['action'] }) {
  return <Status mode={value === 'deny' ? 'critical' : 'positive'} label={value === 'deny' ? 'Запретить' : 'Разрешить'} />;
}

function Detail({ title, children, mono = false }: { title: string; children: ReactNode; mono?: boolean }) {
  return <div className="nms-event-field"><dt><Text type="BTR4" color="secondary">{title}</Text></dt><dd className={mono ? 'nms-event-mono' : undefined}>{children ?? 'Не указано'}</dd></div>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="nms-event-section"><Heading type="H5">{title}</Heading>{children}</section>;
}

function decision(event: NmsEvent): string {
  if (event.result === 'blocked' && event.ruleSnapshot.action === 'allow') {
    return `Историческое правило разрешило соединение. Блокировку выполнил ${event.mechanism === 'none' ? 'неуказанный механизм' : label(event.mechanism)}.`;
  }
  if (event.result === 'blocked' && event.ruleSnapshot.action === 'deny') {
    return 'Соединение заблокировано. Историческое правило запрещало этот трафик.';
  }
  if (event.result === 'detected') return 'Обнаружение зарегистрировано; результат этого события — «Обнаружено».';
  return 'На момент события обработка завершилась с результатом «Разрешено».';
}

function RuleDetails({ rule }: { rule: Rule }) {
  return <dl className="nms-event-fields">
    <Detail title="Правило">{rule.name}</Detail>
    <Detail title="Идентификатор" mono>{rule.id}</Detail>
    <Detail title="Позиция">{rule.position}</Detail>
    <Detail title="Источник" mono>{rule.source}</Detail>
    <Detail title="Назначение" mono>{rule.destination}</Detail>
    <Detail title="Сервис" mono>{rule.protocol === 'any' ? 'Любой' : `${rule.protocol} / ${rule.port ?? 'не указан'}`}</Detail>
    <Detail title="Действие"><RuleAction value={rule.action} /></Detail>
  </dl>;
}

export function EventDetails({ event, devices, currentRule, policyVersion, onClose, onOpenRule }: EventDetailsProps) {
  const [tab, setTab] = useState('details');
  const contentRef = useRef<HTMLDivElement>(null);
  const linkedRule = event && currentRule?.id === event.ruleId ? currentRule : undefined;
  const ruleChanged = !!event && !!linkedRule && ruleFields.some(key => linkedRule[key] !== event.ruleSnapshot[key]);
  const device = event ? devices.find(item => item.id === event.deviceId) : undefined;

  useEffect(() => {
    setTab('details');
    const body = contentRef.current?.closest('.ant-drawer-body');
    if (body) body.scrollTop = 0;
  }, [event?.id]);

  return <Sidebar
    className="nms-event-sidebar"
    size="extraSmall"
    visible={!!event}
    mask={false}
    destroyOnClose
    title={event ? `Событие · ${label(event.type)}` : 'Событие'}
    subtitle={event ? <span className="nms-event-mono">{event.id}</span> : undefined}
    onClose={onClose}
    closeTestId="event-details-close-icon"
    bodyStyle={{ padding: 20 }}
    footerLeft={<Button mode="secondary" onClick={onClose}>Закрыть</Button>}
    footerRight={linkedRule ? <Button mode="primary" onClick={() => onOpenRule(linkedRule)}>Текущее правило</Button> : undefined}
  >
    {event && <div id="nms-event-details" ref={contentRef} className="nms-event-details" role="region" aria-label={`Карточка события ${event.id}`}>
      <div className="nms-event-summary"><Result value={event.result} /><Text type="BTR4" color="secondary">{dateFormat.format(new Date(event.timestamp))} МСК</Text></div>
      <Tabs activeKey={tab} onChange={setTab} noMargin>
        <Tabs.TabPane key="details" tab="Сведения">
          <div className="nms-event-stack">
            {event.result === 'blocked' && event.ruleSnapshot.action === 'allow'
              ? <Alert mode="info">{decision(event)}</Alert>
              : <Text type="BTR4" color="secondary">{decision(event)}</Text>}

            <Section title="Обзор">
              <dl className="nms-event-fields">
                <Detail title="Тип события">{label(event.type)}</Detail>
                <Detail title="Результат"><Result value={event.result} /></Detail>
                <Detail title="Устройство">{device ? <>{device.name}<Text type="BTR4" color="secondary" className="nms-event-subvalue">{event.deviceId}</Text></> : event.deviceId}</Detail>
                <Detail title="Приложение">{event.application}</Detail>
                <Detail title="Механизм">{event.mechanism === 'none' ? 'Отсутствует' : label(event.mechanism)}</Detail>
                <Detail title="Соединение" mono>{event.connectionId}</Detail>
              </dl>
            </Section>

            <Section title="Источник и назначение">
              <dl className="nms-event-fields">
                <Detail title="IP источника"><IpAddress address={event.source} geo={event.sourceGeo} showCountry /></Detail>
                <Detail title="Порт источника" mono>{event.sourcePort}</Detail>
                <Detail title="IP назначения"><IpAddress address={event.destination} geo={event.destinationGeo} showCountry /></Detail>
                <Detail title="Порт назначения" mono>{event.destinationPort}</Detail>
                <Detail title="Протокол" mono>{event.protocol}</Detail>
              </dl>
            </Section>

            <Section title="Детектирование">
              <dl className="nms-event-fields">
                <Detail title="Опасность">{event.severity ? <Status mode={event.severity} label={label(event.severity)} /> : <Text color="secondary">Не указана</Text>}</Detail>
                {event.detection != null && <Detail title="Обнаружение">{event.detection}</Detail>}
                {event.signatureId != null && <Detail title="Сигнатура" mono>{event.signatureId}</Detail>}
                {event.fileName != null && <Detail title="Демонстрационный файл" mono>{event.fileName}</Detail>}
                {event.url != null && <Detail title="Демонстрационный URL" mono>{event.url}</Detail>}
                {event.urlCategory != null && <Detail title="Категория URL">{event.urlCategory}</Detail>}
              </dl>
            </Section>

            <Section title="Историческое правило">
              <div className="nms-event-section-meta"><Text type="BTR4" color="secondary">Снимок при регистрации события</Text><Text type="BTM4">Политика v{event.policyVersion}</Text></div>
              <Text type="BTR4" color="secondary">Изменение текущего правила не меняет историческое событие.</Text>
              <RuleDetails rule={event.ruleSnapshot} />
            </Section>

            <Section title="Текущее правило">
              <div className="nms-event-section-meta"><Text type="BTR4" color="secondary">Сохранённая политика сейчас</Text><Text type="BTM4">Политика v{policyVersion}</Text></div>
              {linkedRule ? <>
                <Status mode={ruleChanged ? 'update' : 'default'} label={ruleChanged ? 'Отличается от исторического снимка' : 'Совпадает с историческим снимком'} />
                <RuleDetails rule={linkedRule} />
              </> : <Text color="secondary">Правило {event.ruleId} отсутствует в текущей политике.</Text>}
            </Section>
          </div>
        </Tabs.TabPane>
        <Tabs.TabPane key="fields" tab="Все поля">
          <div className="nms-event-stack">
            <Text type="BTR4" color="secondary">Все поля зарегистрированного события в JSON, включая исторический снимок правила.</Text>
            <pre className="nms-event-json" tabIndex={0} aria-label="Все поля события в JSON">{JSON.stringify(event, null, 2)}</pre>
          </div>
        </Tabs.TabPane>
      </Tabs>
    </div>}
  </Sidebar>;
}
