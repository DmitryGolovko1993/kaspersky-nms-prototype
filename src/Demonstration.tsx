import type { DomainState, Scenario } from '../shared/types';

export const scenarioLabels:Record<Scenario,string>={
  none:'Без искусственных сбоев',
  'deployment-fail':'Общий сбой следующего применения',
  'ngfw3-offline':'NGFW-3 недоступен при следующем применении',
  'events-error':'Ошибка следующей загрузки событий',
  'events-timeout':'Тайм-аут следующей загрузки событий',
  'dashboard-error':'Ошибка следующей загрузки дашборда',
  'dashboard-timeout':'Тайм-аут следующей загрузки дашборда',
};
const attemptNames:Record<string,string>={waiting:'Ожидание',applying:'Применяется',success:'Успешно',error:'Ошибка'};
const operationNames:Record<string,string>={running:'Применяется',applied:'Применено',partial:'Частично применено',failed:'Не применено'};
export function DemoControls({scenario,busy,onChange}:{scenario:Scenario;busy:boolean;onChange:(scenario:Scenario)=>void}){
  return <section className="panel panel-pad demo-controls"><span className="eyebrow">СЛУЖЕБНЫЙ ИНСТРУМЕНТ ДЕМОНСТРАТОРА</span><h2>Воспроизводимые сбои</h2><p>Сценарий срабатывает один раз при следующем подходящем действии. Повтор после ошибки выполняется без дополнительной настройки. Выбор сценария доступен в обеих демонстрационных ролях.</p><label>Следующий искусственный сбой<select aria-label="Следующий искусственный сбой" value={scenario} disabled={busy} onChange={e=>onChange(e.target.value as Scenario)}>{Object.entries(scenarioLabels).map(([value,title])=><option key={value} value={value}>{title}</option>)}</select></label><div className="notice">{scenario==='none'?'Все действия выполняются в обычном демонстрационном режиме.':`Ожидает действия: ${scenarioLabels[scenario]}. Перейдите к соответствующему экрану и запустите загрузку или применение.`}</div></section>;
}
export function DeploymentPanel({state,busy,onRetry,onApply}:{state:DomainState;busy:boolean;onRetry:()=>void;onApply:()=>void}){
  const operation=state.operation;
  const running=operation?.status==='running';
  const errors=operation?.targets.filter(t=>t.status==='error')||[];
  const stale=!!operation&&operation.version!==state.policy.version;
  const administrator=state.ui.role==='admin';
  return <><div className="device-grid">{state.devices.map(device=>{
    const target=operation?.targets.find(t=>t.deviceId===device.id);
    return <article className={`device-card detailed ${target?.status==='error'?'device-error':''}`} key={device.id}><div className="device-heading"><div><strong>{device.name}</strong><small>Применена версия v{device.appliedVersion}</small></div><span className={`badge ${device.status}`}><i/>{attemptNames[device.status]}</span></div>{target?.message&&<p className="target-error">{target.message}</p>}{target?.status==='error'&&target.requestId&&<div className="target-request"><span>Идентификатор запроса</span><code>{target.requestId}</code></div>}</article>;
  })}</div>{operation&&<section className="panel operation-panel" aria-live="polite"><div className="operation-heading"><div><span className="eyebrow">ПОСЛЕДНЯЯ ОПЕРАЦИЯ · ПОЛИТИКА v{operation.version}</span><h2>{operationNames[operation.status]}</h2><p>{operation.targets.filter(t=>t.status==='success').length} из {operation.targetDeviceIds.length} устройств получили целевую версию</p></div><span className={`badge ${operation.status}`}><i/>{operationNames[operation.status]}</span></div><div className="operation-details"><span>Начало: {new Date(operation.startedAt).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})} МСК</span><span>Операция: <code>{operation.id}</code></span></div>{stale&&<div className="notice warning">Эта операция относится к версии v{operation.version}. Сейчас сохранена v{state.policy.version}. {errors.length?'Повтор старой операции недоступен. ':''}Примените актуальную версию на все три NGFW.{administrator&&!running&&<button className="button secondary" disabled={busy} onClick={onApply}>Применить v{state.policy.version}</button>}</div>}{errors.length>0&&!stale&&!running&&<div className="retry-row"><div><strong>Повтор только для неуспешных целей</strong><p>{errors.map(t=>state.devices.find(d=>d.id===t.deviceId)?.name||t.deviceId).join(', ')} · политика v{operation.version}. Успешные устройства повторно не затрагиваются.</p></div><button className="button primary" disabled={!administrator||busy} title={!administrator?'Повтор доступен администратору':''} onClick={onRetry}>Повторить для {errors.length===1?(state.devices.find(d=>d.id===errors[0].deviceId)?.name||'устройства'):'неуспешных NGFW'}</button></div>}{!administrator&&errors.length>0&&<p className="soc-retry-note">Аналитик SOC может просмотреть результат. Для повтора выберите роль администратора.</p>}</section>}</>;
}
