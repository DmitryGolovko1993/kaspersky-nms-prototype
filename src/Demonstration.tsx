import { Alert } from '@kaspersky/hexa-ui/alert';
import { Button } from '@kaspersky/hexa-ui/button';
import { Card } from '@kaspersky/hexa-ui/card';
import { Select } from '@kaspersky/hexa-ui/select';
import { Status } from '@kaspersky/hexa-ui/status';
import type { DomainState, Scenario } from '../shared/types';
import './filters-hexa.css';

export const scenarioLabels: Record<Scenario,string> = {
  none:'Без искусственных сбоев',
  'deployment-fail':'Общий сбой следующего применения',
  'ngfw3-offline':'NGFW-3 недоступен при следующем применении',
  'events-error':'Ошибка следующей загрузки событий',
  'events-timeout':'Тайм-аут следующей загрузки событий',
  'dashboard-error':'Ошибка следующей загрузки дашборда',
  'dashboard-timeout':'Тайм-аут следующей загрузки дашборда'
};
const attemptNames:Record<string,string> = {waiting:'Ожидание',applying:'Применяется',success:'Успешно',error:'Ошибка'};
const operationNames:Record<string,string> = {running:'Применяется',applied:'Применено',partial:'Частично применено',failed:'Не применено'};
const attemptModes = {waiting:'not-active',applying:'inProgress',success:'positive',error:'critical'} as const;
const operationModes = {running:'inProgress',applied:'positive',partial:'medium',failed:'critical'} as const;

export function DemoControls({scenario,busy,onChange}:{scenario:Scenario;busy:boolean;onChange:(scenario:Scenario)=>void}) {
  const id = 'hexa-next-demo-scenario';
  return <Card title={{value:'Воспроизводимые сбои'}} className="hexa-demo-controls"><div className="hexa-stack"><p>Служебный инструмент демонстратора. Сценарий срабатывает один раз при следующем подходящем действии. Повтор после ошибки выполняется без дополнительной настройки.</p><div className="hexa-filter-field"><label htmlFor={id}>Следующий искусственный сбой</label><Select id={id} value={scenario} disabled={busy} style={{width:'100%'}} options={Object.entries(scenarioLabels).map(([value,label])=>({value,label}))} onChange={value=>onChange(value as Scenario)}/></div><Alert mode={scenario==='none'?'info':'warning'}>{scenario==='none'?'Все действия выполняются в обычном демонстрационном режиме.':`Ожидает действия: ${scenarioLabels[scenario]}. Откройте соответствующий экран и запустите загрузку или применение.`}</Alert><p className="hexa-secondary-text">Сценарии доступны обеим ролям. Переключение сбоя не предоставляет аналитику SOC права изменять политику.</p></div></Card>;
}

export function DeploymentPanel({state,busy,onRetry,onApply}:{state:DomainState;busy:boolean;onRetry:()=>void;onApply:()=>void}) {
  const operation = state.operation;
  const running = operation?.status==='running';
  const errors = operation?.targets.filter(target=>target.status==='error') || [];
  const stale = !!operation && operation.version!==state.policy.version;
  const administrator = state.ui.role==='admin';
  return <div className="hexa-deployment-stack"><div className="hexa-device-grid">{state.devices.map(device=>{
    const target = operation?.targets.find(item=>item.deviceId===device.id);
    return <Card key={device.id} title={{value:device.name}} size="small"><div className="hexa-stack"><div className="hexa-device-version"><span>Применена версия <strong>v{device.appliedVersion}</strong></span><Status mode={attemptModes[device.status]} label={attemptNames[device.status]}/></div>{target?.message&&<Alert mode="error">{target.message}</Alert>}{target?.status==='error'&&target.requestId&&<div className="hexa-request-id"><span>Идентификатор запроса</span><code>{target.requestId}</code></div>}</div></Card>;
  })}</div>
  {operation&&<Card title={{value:`Последняя операция · политика v${operation.version}`}}><div className="hexa-stack" aria-live="polite"><div className="hexa-operation-summary"><div><h3>{operationNames[operation.status]}</h3><p>{operation.targets.filter(target=>target.status==='success').length} из {operation.targetDeviceIds.length} устройств получили целевую версию.</p></div><Status mode={operationModes[operation.status]} label={operationNames[operation.status]}/></div><div className="hexa-operation-meta"><span>Начало: {new Date(operation.startedAt).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})} МСК</span><span>Операция: <code>{operation.id}</code></span></div>
  {stale&&<Alert mode="warning"><div>Эта операция относится к версии v{operation.version}. Сейчас сохранена v{state.policy.version}. {errors.length>0?'Повтор старой операции недоступен. ':''}Примените актуальную версию на все три NGFW.{administrator&&!running&&<div className="hexa-alert-action"><Button mode="secondary" disabled={busy} onClick={onApply}>Применить v{state.policy.version}</Button></div>}</div></Alert>}
  {errors.length>0&&!stale&&!running&&<div className="hexa-retry-row"><div><strong>Повтор только для неуспешных целей</strong><p>{errors.map(target=>state.devices.find(device=>device.id===target.deviceId)?.name||target.deviceId).join(', ')} · политика v{operation.version}. Успешные устройства повторно не затрагиваются.</p></div><Button mode="primary" disabled={!administrator||busy} onClick={onRetry}>Повторить для {errors.length===1?(state.devices.find(device=>device.id===errors[0].deviceId)?.name||'устройства'):'неуспешных NGFW'}</Button></div>}
  {!administrator&&errors.length>0&&<Alert mode="info">Аналитик SOC может просмотреть результат. Для повтора выберите роль администратора.</Alert>}
  </div></Card>}
  </div>;
}
