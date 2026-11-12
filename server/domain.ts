import { randomUUID } from 'node:crypto';
import { DEMO_START, DEMO_END, type DomainAction, type DomainState, type EventFilters, type NmsEvent, type RuleInput, type Scenario, type UiState } from '../shared/types.js';
import { createFixtures } from '../shared/fixtures.js';
import { aggregateDashboard, eventsToCsv, filterEvents, paginate } from '../shared/analytics.js';
import { validateFilters, validateRule } from '../shared/validation.js';

export class DomainError extends Error {
  constructor(public status: number, public code: string, message: string, public fields?: Record<string,string>) {super(message);this.name='DomainError';}
}
function freezeDeep<T>(value:T):T { if(value && typeof value==='object') {Object.freeze(value);for(const child of Object.values(value))freezeDeep(child);}return value; }
export function createDomain(options: {fullDataset?:boolean;deploymentDelayMs?:number;onAction?:(event:DomainAction)=>void} = {}) {
  const fixtures=createFixtures(options.fullDataset ?? false);
  const events=freezeDeep(fixtures.events);
  const state:DomainState={ui:{role:'soc',screen:'dashboards',tab:'security',analyticsFilters:{from:DEMO_START,to:DEMO_END},filters:{from:DEMO_START,to:DEMO_END},page:1,sort:'desc'},policy:fixtures.policy,devices:fixtures.devices,operation:null,scenario:'none'};
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const saves = new Map<string,{signature:string,result:{changed:boolean;version:number}}>();
  const applies = new Map<string,string>();
  function emit(event:DomainAction) {options.onAction?.(event);}
  function later(callback:()=>void,delay:number) {const timer=setTimeout(()=>{timers.delete(timer);callback();},delay);timers.add(timer);}
  function requireAdmin() {if(state.ui.role!=='admin')throw new DomainError(403,'ROLE_FORBIDDEN','Роль SOC допускает только просмотр. Для изменения политики выберите администратора.');}
  function checkIdle() {if(state.operation?.status==='running')throw new DomainError(409,'DEPLOYMENT_RUNNING','Дождитесь завершения текущего применения.');}
  function checkRequestKey(key:unknown) {if(typeof key!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(key))throw new DomainError(400,'VALIDATION','Некорректный идентификатор действия. Повторите действие.');}
  function validFilters(input:unknown) {const checked=validateFilters(input);if(!checked.value)throw new DomainError(400,'VALIDATION','Проверьте условия фильтра.',checked.errors);return checked.value;}
  function updatePreferences(patch:unknown) {
    if(!patch || typeof patch!=='object' || Array.isArray(patch))throw new DomainError(400,'VALIDATION','Некорректные настройки.');
    const data=patch as Record<string,unknown>, next:UiState=structuredClone(state.ui);
    for(const [key,value] of Object.entries(data)) {
      if(key==='role' && (value==='soc'||value==='admin'))next.role=value;
      else if(key==='screen' && typeof value==='string' && ['dashboards','events','rules','demo'].includes(value))next.screen=value as UiState['screen'];
      else if(key==='tab' && (value==='security'||value==='traffic'))next.tab=value;
      else if(key==='sort' && (value==='asc'||value==='desc'))next.sort=value;
      else if(key==='page' && Number.isInteger(value) && Number(value)>0)next.page=Number(value);
      else if(key==='filters')next.filters=validFilters(value);
      else if(key==='analyticsFilters') {
        if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(field=>!['from','to','deviceIds'].includes(field)))throw new DomainError(400,'VALIDATION','Общий контекст аналитики допускает только период и устройства.');
        next.analyticsFilters=validFilters(value);
      }
      else throw new DomainError(400,'VALIDATION','Некорректные настройки интерфейса.');
    }
    if(data.filters!==undefined && JSON.stringify(next.filters)!==JSON.stringify(state.ui.filters))next.page=1;
    state.ui=next;return structuredClone(next);
  }
  function getEvent(id:string) {const event=events.find(event=>event.id===id);if(!event)throw new DomainError(404,'NOT_FOUND','Событие не найдено.');return structuredClone(event);}
  function getRule(id:string) {const rule=state.policy.rules.find(rule=>rule.id===id);if(!rule)throw new DomainError(404,'NOT_FOUND','Правило не найдено.');return structuredClone(rule);}
  function saveRule(id:string,input:unknown,expectedVersion:number,requestId:string,diagnosticRequestId=requestId) {
    requireAdmin(); checkIdle();checkRequestKey(requestId);
    const checked=validateRule(input);if(!checked.value)throw new DomainError(400,'VALIDATION','Проверьте поля правила.',checked.errors);
    const signature=JSON.stringify({id,input:checked.value,expectedVersion});
    const previous=saves.get(requestId);
    if(previous) {if(previous.signature!==signature)throw new DomainError(409,'REQUEST_CONFLICT','Идентификатор запроса уже использован. Повторите действие.');return previous.result;}
    if(expectedVersion!==state.policy.version)throw new DomainError(409,'STALE_VERSION','Политика уже изменена. Откройте актуальное правило и повторите правку.');
    const index=state.policy.rules.findIndex(rule=>rule.id===id);
    if(index<0)throw new DomainError(404,'NOT_FOUND','Правило не найдено.');
    const old=state.policy.rules[index], changed=(Object.keys(checked.value) as (keyof RuleInput)[]).some(key=>old[key]!==checked.value![key]);
    if(changed) {state.policy.rules[index]={...old,...checked.value};state.policy.version++;}
    const result={changed,version:state.policy.version};saves.set(requestId,{signature,result});
    if(saves.size>1000)saves.delete(saves.keys().next().value!);
    emit({action:'rule.save',component:'policy',requestId:diagnosticRequestId,outcome:'success',policyVersion:state.policy.version});
    return result;
  }
  function execute(targetIds:string[],requestId:string) {
    const operation=state.operation!,scenario=state.scenario==='deployment-fail'||state.scenario==='ngfw3-offline'?state.scenario:'none';
    if(scenario!=='none')state.scenario='none';
    operation.status='running';operation.finishedAt=null;
    for(const target of operation.targets)if(targetIds.includes(target.deviceId)){target.status='waiting';delete target.errorCode;delete target.message;target.requestId=requestId;state.devices.find(device=>device.id===target.deviceId)!.status='waiting';}
    const delay=Math.max(1,options.deploymentDelayMs??2000);
    targetIds.forEach((deviceId,index)=>{
      later(()=>{const target=operation.targets.find(target=>target.deviceId===deviceId)!;target.status='applying';state.devices.find(device=>device.id===deviceId)!.status='applying';},Math.floor(delay*0.08)+Math.floor(delay*0.08*index));
      later(()=>{
        const target=operation.targets.find(target=>target.deviceId===deviceId)!,device=state.devices.find(device=>device.id===deviceId)!;
        const failed=scenario==='deployment-fail'||scenario==='ngfw3-offline'&&deviceId==='ngfw-3';
        target.status=failed?'error':'success';device.status=target.status;
        if(failed){target.errorCode=scenario==='ngfw3-offline'?'DEVICE_UNAVAILABLE':'DEMO_APPLY_FAILED';target.message=scenario==='ngfw3-offline'?'NGFW-3 недоступен. Повторите применение для устройства.':'Демонстрационный сбой применения. Повторите попытку.';}
        else device.appliedVersion=operation.version;
        emit({action:'deployment.target',component:'deployment',requestId,outcome:failed?'error':'success',...(failed?{errorCode:target.errorCode}:{}),policyVersion:operation.version,operationId:operation.id,deviceId,scenarioCode:scenario});
        if(operation.targets.every(target=>target.status==='success'||target.status==='error')){
          const successes=operation.targets.filter(target=>target.status==='success').length;
          operation.status=successes===operation.targets.length?'applied':successes?'partial':'failed';operation.finishedAt=new Date().toISOString();
          emit({action:'deployment.finish',component:'deployment',requestId,outcome:operation.status==='applied'?'success':'error',...(operation.status!=='applied'?{errorCode:'APPLY_INCOMPLETE'}:{}),policyVersion:operation.version,operationId:operation.id,scenarioCode:scenario});
        }
      },Math.floor(delay*(0.65+0.35*(index+1)/targetIds.length)));
    });
  }
  function startDeployment(requestId:string,diagnosticRequestId=requestId) {
    requireAdmin();checkRequestKey(requestId);
    if(applies.has(requestId)) {if(!state.operation||state.operation.id!==applies.get(requestId))throw new DomainError(409,'STALE_OPERATION','Этот запрос относится к предыдущему применению.');return structuredClone(state.operation);}
    checkIdle();
    const snapshot=freezeDeep(structuredClone(state.policy));
    state.operation={id:randomUUID(),requestId:diagnosticRequestId,version:snapshot.version,snapshot,targetDeviceIds:[...snapshot.targetDeviceIds],startedAt:new Date().toISOString(),finishedAt:null,status:'running',targets:snapshot.targetDeviceIds.map(deviceId=>({deviceId,status:'waiting',requestId:diagnosticRequestId}))};
    applies.set(requestId,state.operation.id);
    if(applies.size>1000)applies.delete(applies.keys().next().value!);
    emit({action:'deployment.start',component:'deployment',requestId:diagnosticRequestId,outcome:'started',policyVersion:snapshot.version,operationId:state.operation.id});
    execute(snapshot.targetDeviceIds,diagnosticRequestId);return structuredClone(state.operation);
  }
  function retryDeployment(operationId:string,requestId:string) {
    requireAdmin();checkIdle();
    const operation=state.operation;
    if(!operation||operation.id!==operationId)throw new DomainError(404,'NOT_FOUND','Операция не найдена.');
    if(operation.version!==state.policy.version)throw new DomainError(409,'STALE_OPERATION','Сохранена новая версия политики. Примените актуальную версию на все устройства.');
    const targets=operation.targets.filter(target=>target.status==='error').map(target=>target.deviceId);
    if(!targets.length)throw new DomainError(409,'NO_FAILED_TARGETS','Нет устройств для повторного применения.');
    emit({action:'deployment.retry',component:'deployment',requestId,outcome:'started',policyVersion:operation.version,operationId});
    execute(targets,requestId);return structuredClone(operation);
  }
  function setScenario(code:unknown,requestId=randomUUID()) {
    if(typeof code!=='string'||!['none','deployment-fail','ngfw3-offline','events-error','events-timeout','dashboard-error','dashboard-timeout'].includes(code))throw new DomainError(400,'VALIDATION','Неизвестный демонстрационный сценарий.');
    state.scenario=code as Scenario;emit({action:'scenario.select',component:'demo',requestId,outcome:'success',scenarioCode:state.scenario});return state.scenario;
  }
  function consumeLoadFailure(component:'events'|'dashboard'): null|'error'|'timeout' {
    if(state.scenario===`${component}-error`){state.scenario='none';return 'error';}
    if(state.scenario===`${component}-timeout`){state.scenario='none';return 'timeout';}
    return null;
  }
  return {state,events,getState:()=>structuredClone(state),updatePreferences,getEvent,getRule,saveRule,startDeployment,retryDeployment,setScenario,consumeLoadFailure,
    queryEvents:(filters:EventFilters=state.ui.filters,page=state.ui.page,sort:'asc'|'desc'=state.ui.sort)=>{if(!Number.isInteger(page)||page<1||!['asc','desc'].includes(sort))throw new DomainError(400,'VALIDATION','Некорректная страница или сортировка.');return paginate(filterEvents(events,validFilters(filters),sort),page);},
    dashboard:(kind:'security'|'traffic'=state.ui.tab,filters:EventFilters=state.ui.analyticsFilters)=>{if(!['security','traffic'].includes(kind))throw new DomainError(400,'VALIDATION','Неизвестный дашборд.');return aggregateDashboard(events,kind,validFilters(filters));},
    exportCsv:(filters:EventFilters=state.ui.filters,sort:'asc'|'desc'=state.ui.sort)=>eventsToCsv(filterEvents(events,validFilters(filters),sort)),
    dispose:()=>{for(const timer of timers)clearTimeout(timer);timers.clear();}
  };
}
export type Domain = ReturnType<typeof createDomain>;
