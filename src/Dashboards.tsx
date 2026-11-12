import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@kaspersky/hexa-ui/button';
import { Card } from '@kaspersky/hexa-ui/card';
import { Heading, Text } from '@kaspersky/hexa-ui/typography';
import { Status } from '@kaspersky/hexa-ui/status';
import { ArrowRight } from '@kaspersky/hexa-ui-icons/16';
import { BarChart, LineChart, LocalizationProvider, PieChart } from '@kaspersky/hexa-ui-charts';
import type { DashboardData, DashboardWidget, EventFilters } from '../shared/types';
import './dashboards.css';

export interface DashboardsProps {
  data: DashboardData;
  tab: 'security' | 'traffic';
  global: EventFilters;
  onDrill: (filters: EventFilters) => void;
}

const format = (value: number) => new Intl.NumberFormat('ru-RU').format(value);
const colors = {
  primary: 'var(--color--marina_500)',
  secondary: 'var(--color--violet_500)',
  critical: 'var(--color--red_500)',
  high: 'var(--color--orange_500)',
  medium: 'var(--color--yellow_500)',
  low: 'var(--color--marina_400)',
  none: 'var(--color--neutral_400)',
  blocked: 'var(--color--red_500)',
  allowed: 'var(--color--emerald_500)',
  detected: 'var(--color--orange_500)'
};
const semanticOrder = ['critical', 'high', 'medium', 'low', 'none', 'blocked', 'detected', 'allowed'];

function ChartFrame({ height, children, className = '' }: { height: number; children: (width: number) => ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(entries => {
      const next = Math.floor(entries[0].contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className={`nms-chart-frame ${className}`} style={{ height }}>{width > 0 && children(width)}</div>;
}

function WidgetHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <header className="nms-widget-heading"><div><Heading type="H5">{title}</Heading><Text type="BTR4" color="secondary">{description}</Text></div>{action}</header>;
}

function EmptyChart() {
  return <div className="nms-chart-empty"><Text type="BTM3">Нет событий за выбранный период</Text><Text type="BTR4" color="secondary">Измените период или список NGFW.</Text></div>;
}

function Kpi({ title, value, description, onClick, tone = 'primary' }: { title: string; value: number; description: string; onClick?: () => void; tone?: keyof typeof colors }) {
  return <Card className="nms-kpi" size="medium" mode="base"><div className="nms-kpi-inner"><Text type="BTR3" color="secondary">{title}</Text><Heading type="H1" className="nms-kpi-value" style={{ color: colors[tone] }}>{format(value)}</Heading><div className="nms-kpi-bottom"><Text type="BTR4" color="secondary">{description}</Text>{onClick && <Button mode="tertiary" size="small" iconAfter={<ArrowRight />} onClick={onClick}>События</Button>}</div></div></Card>;
}

function Timeline({ widget, onDrill }: { widget: DashboardWidget; onDrill: DashboardsProps['onDrill'] }) {
  const items = widget.items;
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const max = Math.max(...items.map(item => item.value), 1);
  const chartData = [{
    name: widget.unit,
    color: colors.primary,
    data: items.map((item, index) => ({ metric: index, title: item.label, value: item.value, originalPayload: item.filters }))
  }];
  return <Card className="nms-dashboard-widget nms-timeline-widget" size="large"><WidgetHeading title={widget.title} description={`${format(total)} ${widget.unit} · время МСК`} action={<Status mode="info" label="Динамика" />} />
    {total === 0 ? <EmptyChart /> : <>
      <ChartFrame height={230}>{width => <LineChart<EventFilters>
        data={chartData} width={width} height={230} lineWidth={2.5} pointSize={4}
        gradient showTooltip domain={{ x: [-0.15, Math.max(items.length - 1, 0.15) + 0.15], y: [0, Math.ceil(max * 1.15)] }}
        xTickFormat={tick => Number.isInteger(Number(tick)) ? items[Number(tick)]?.label || '' : ''}
        yTickFormat={tick => format(Number(tick))} yTickCount={5}
        padding={{ left: 28, right: 18, top: 20, bottom: 28 }}
        onClickData={(_event, point) => { if (point.originalPayload) onDrill(point.originalPayload); }}
      />}</ChartFrame>
      <div className="nms-timeline-values" aria-label="Периоды графика и число событий">{items.map(item => <Button key={item.key} mode="tertiary" size="small" className="nms-timeline-value" onClick={() => onDrill(item.filters)}><span>{item.label}</span><strong>{format(item.value)}</strong></Button>)}</div>
    </>}
  </Card>;
}

function Distribution({ widget, onDrill }: { widget: DashboardWidget; onDrill: DashboardsProps['onDrill'] }) {
  const items = [...widget.items].sort((a, b) => semanticOrder.indexOf(a.key) - semanticOrder.indexOf(b.key));
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const chartData = items.map(item => ({ metric: item.label, value: item.value, color: colors[item.key as keyof typeof colors] || colors.primary, originalPayload: item.filters }));
  const title = widget.id === 'severity' ? 'Опасность событий' : 'Результаты обработки';
  return <Card className="nms-dashboard-widget nms-distribution-widget" size="large"><WidgetHeading title={title} description={widget.unit} />
    {total === 0 ? <EmptyChart /> : <>
      <div className="nms-donut-wrap" aria-label={`${title}: ${format(total)} ${widget.unit}`}>
        <PieChart<EventFilters> data={chartData} width={194} height={194} innerRadiusRatio={0.72} padAngle={1.2} showTooltip
          onClickData={(_event, point) => { if (point.originalPayload) onDrill(point.originalPayload); }} />
        <div className="nms-donut-total"><Heading type="H2">{format(total)}</Heading><Text type="BTR4" color="secondary">всего</Text></div>
      </div>
      <div className="nms-donut-legend" aria-label="Категории диаграммы">{items.map(item => <div className="nms-donut-legend-row" key={item.key}>
        <span className="nms-series-marker" style={{ backgroundColor: colors[item.key as keyof typeof colors] || colors.primary }} />
        <Button mode="tertiary" size="small" onClick={() => onDrill(item.filters)}>{item.label}</Button>
        <Text type="BTM3">{format(item.value)}</Text><Text type="BTR4" color="secondary">{new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(item.value / total * 100)}%</Text>
      </div>)}</div>
    </>}
  </Card>;
}

function Ranking({ widget, onDrill, tone = 'primary' }: { widget: DashboardWidget; onDrill: DashboardsProps['onDrill']; tone?: 'primary' | 'secondary' }) {
  const total = widget.items.reduce((sum, item) => sum + item.value, 0);
  const chartData = [{ name: widget.unit, color: colors[tone], data: widget.items.map(item => ({ metric: item.label, value: item.value, originalPayload: item.filters })) }];
  const title = widget.id === 'sources' ? 'Топ-5 источников' : widget.id === 'rules' ? 'Топ-5 правил' : 'Топ-5 приложений';
  return <Card className="nms-dashboard-widget nms-ranking-widget" size="large"><WidgetHeading title={title} description={`${widget.unit} · ${format(total)} в показанных строках`} />
    {!widget.items.length ? <EmptyChart /> : <>
      <ChartFrame height={widget.id === 'rules' ? 212 : 206}>{width => <BarChart<EventFilters>
        data={chartData} width={width} height={widget.id === 'rules' ? 212 : 206} horizontal showTooltip barWidth={16}
        xTickFormat={tick => String(tick).length > 18 ? `${String(tick).slice(0, 17)}…` : String(tick)} yTickFormat={tick => format(Number(tick))}
        padding={{ top: 12, bottom: 20, left: 12, right: 20 }}
        minTickLabel={{ y: 5, xHorizontal: widget.id === 'sources' ? 18 : 16, xVertical: 10 }}
        onClickData={(_event, point) => { if (point.originalPayload) onDrill(point.originalPayload); }}
      />}</ChartFrame>
      <div className="nms-ranking-table" role="table" aria-label={`${title}: точные значения`}>
        <div className="nms-ranking-table-head" role="row"><Text role="columnheader" type="BTR4" color="secondary">{widget.id === 'sources' ? 'Источник' : widget.id === 'rules' ? 'Правило' : 'Приложение'}</Text><Text role="columnheader" type="BTR4" color="secondary">{widget.unit}</Text></div>
        {widget.items.map((item, index) => <div className="nms-ranking-table-row" role="row" key={item.key}><div role="cell"><Text className="nms-rank-number" type="BTR4" color="secondary">{String(index + 1).padStart(2, '0')}</Text><Button mode="tertiary" size="small" onClick={() => onDrill(item.filters)}>{item.label}</Button></div><Text role="cell" type="BTM3">{format(item.value)}</Text></div>)}
      </div>
    </>}
  </Card>;
}

export function Dashboards({ data, tab, global, onDrill }: DashboardsProps) {
  const security = tab === 'security';
  const base: EventFilters = { ...global, types: security ? ['ips', 'antivirus', 'url'] : ['connection'] };
  const timeline = data.widgets.find(widget => widget.id === 'timeline');
  const distribution = data.widgets.find(widget => widget.id === (security ? 'severity' : 'results'));
  const source = data.widgets.find(widget => widget.id === (security ? 'sources' : 'applications'));
  const fourth = data.widgets.find(widget => widget.id === (security ? 'results' : 'rules'));
  const extra = security ? distribution?.items.find(item => item.key === 'critical') : distribution?.items.find(item => item.key === 'allowed');
  const extraFilters: EventFilters = security ? { severities: ['critical'] } : { results: ['allowed'] };
  return <LocalizationProvider locale="ru"><section className="nms-dashboards" aria-label={security ? 'Дашборд безопасности' : 'Дашборд трафика и правил'}>
    <div className="nms-dashboard-kpis">
      <Kpi title={security ? 'События защиты' : 'Сетевые соединения'} value={security ? data.protectionCount : data.connectionCount} description="За выбранный период" onClick={() => onDrill(base)} />
      <Kpi title="Заблокировано" value={data.blockedCount} description={security ? 'Механизмами защиты' : 'Итог обработки соединения'} tone="blocked" onClick={() => onDrill({ ...base, results: ['blocked'] })} />
      <Kpi title={security ? 'Критическая опасность' : 'Разрешено'} value={extra?.value || 0} description={security ? 'События защиты' : 'Итог обработки соединения'} tone={security ? 'critical' : 'allowed'} onClick={() => onDrill({ ...base, ...extraFilters })} />
      <Kpi title="Устройства в аналитике" value={global.deviceIds?.length || 3} description="Из трёх демонстрационных NGFW" tone="secondary" />
    </div>
    <div className={`nms-dashboard-grid ${security ? 'nms-dashboard-security' : 'nms-dashboard-traffic'}`}>
      {timeline && <Timeline widget={timeline} onDrill={onDrill} />}
      {distribution && <Distribution widget={distribution} onDrill={onDrill} />}
      {source && <Ranking widget={source} onDrill={onDrill} />}
      {fourth && (security ? <Distribution widget={fourth} onDrill={onDrill} /> : <Ranking widget={fourth} onDrill={onDrill} tone="secondary" />)}
    </div>
    <Card className="nms-investigation-card" size="medium" mode="filled"><div className="nms-investigation-inner"><div><Text type="BTM3">{security ? 'Правило разрешило соединение. Почему IPS его заблокировал?' : 'Почему заблокировано HTTPS-соединение?'}</Text><Text type="BTR4" color="secondary">{security ? 'Перейдите от события защиты к историческому решению и текущему правилу.' : 'Исследуйте событие, измените существующее правило и примените новую версию политики.'}</Text></div><Button mode="secondary" iconAfter={<ArrowRight />} onClick={() => onDrill({ ...global, types: [security ? 'ips' : 'connection'], ruleIds: [security ? 'rule-002' : 'rule-001'] })}>Исследовать</Button></div></Card>
    <Text type="BTR4" color="secondary">Нажмите точку, сегмент диаграммы или строку, чтобы открыть события с теми же условиями. Исторические данные не меняются после применения политики.</Text>
  </section></LocalizationProvider>;
}
