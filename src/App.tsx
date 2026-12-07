import { useEffect, useRef, useState } from 'react';
import type { EventFilters as Filters, Rule, NmsEvent, UiState as UI, DashboardData as Dashboard, EventPage, Scenario } from '../shared/types';
import { DEMO_END, DEMO_START } from '../shared/types';
import { validateRule } from '../shared/validation';
import { applyEventCellFilter, type EventCellField } from '../shared/event-cell-filter';
import { Workspace } from './Workspace';
import type {State, ErrorInfo} from './view-types';
const globalFilters=(f:Filters):Filters=>({from:f.from||DEMO_START,to:f.to||DEMO_END,...(f.deviceIds?.length?{deviceIds:f.deviceIds}:{})});
const isRunning=(s:State|null)=>s?.operation?.status==='running';
let responseRunId='';
async function request<T>(path:string,options:RequestInit={}):Promise<T> {
  let response:Response;
  try { response = await fetch(path,{...options,headers:{'Content-Type':'application/json',...options.headers}}); }
  catch { throw {message:'Нет связи с локальным сервером. Запустите приложение и повторите запрос.'}; }
  const nextRunId=response.headers.get('X-Run-Id');
  if(nextRunId){const changed=!!responseRunId&&responseRunId!==nextRunId;responseRunId=nextRunId;if(changed)window.dispatchEvent(new Event('nms-run-changed'));}
  const data = await response.json();
  if (!response.ok) throw {message: typeof data.error==='string'?data.error:(data.error?.message||data.message||'Запрос не выполнен. Повторите действие.'),requestId:data.requestId||data.error?.requestId,fields:data.fields||data.error?.fields,code:data.code||data.error?.code};
  return data;
}
export default function App(){
  const [state,setState]=useState<State|null>(null),[fatal,setFatal]=useState<ErrorInfo|null>(null),[error,setError]=useState<ErrorInfo|null>(null);
  const [dashboard,setDashboard]=useState<Dashboard|null>(null),[events,setEvents]=useState<EventPage|null>(null),[loading,setLoading]=useState(false);
  const [selected,setSelected]=useState<NmsEvent|null>(null),[editor,setEditor]=useState<Rule|null>(null),[original,setOriginal]=useState<Rule|null>(null);
  const [saveError,setSaveError]=useState<ErrorInfo|null>(null),[busy,setBusy]=useState(false),[showApply,setShowApply]=useState(false),[release,setRelease]=useState<any>(null),[toast,setToast]=useState('');
  const [search,setSearch]=useState(''),[reload,setReload]=useState(0);
  const [eventSearchReset,setEventSearchReset]=useState(0);
  const sequence=useRef(0),eventSequence=useRef(0),uiQueue=useRef(Promise.resolve()),current=useRef<State|null>(null),run=useRef(''),uiEpoch=useRef(0);
  current.current=state;
  const [confirmLeave,setConfirmLeave]=useState<(()=>void)|null>(null);
  const dirty=!!editor&&JSON.stringify(editor)!==JSON.stringify(original);
  async function loadState(){
    try{const epoch=uiEpoch.current;await uiQueue.current;const next=await request<State>('/api/state');if(run.current&&run.current!==next.runId){closeEvent();setEditor(null);setOriginal(null);setDashboard(null);setEvents(null);setToast('Началась новая демосессия. Исходное состояние восстановлено.');}else if(epoch!==uiEpoch.current&&current.current){next.ui=current.current.ui;}run.current=next.runId;setState(next);setFatal(null);return next;}
    catch(e){setFatal(e as ErrorInfo);return null;}
  }
  useEffect(()=>{void loadState();},[]);
  useEffect(()=>{let refreshing=false;const handle=()=>{sequence.current++;eventSequence.current++;if(refreshing)return;refreshing=true;void loadState().then(()=>setReload(value=>value+1)).finally(()=>{refreshing=false;});};window.addEventListener('nms-run-changed',handle);return()=>{eventSequence.current++;window.removeEventListener('nms-run-changed',handle);};},[]);
  useEffect(()=>{const report=()=>{void fetch('/api/client-error',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).catch(()=>{});};window.addEventListener('error',report);window.addEventListener('unhandledrejection',report);return()=>{window.removeEventListener('error',report);window.removeEventListener('unhandledrejection',report);};},[]);
  useEffect(()=>{if(!toast)return;const id=setTimeout(()=>setToast(''),6000);return()=>clearTimeout(id);},[toast]);
  useEffect(()=>{const handler=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);},[dirty]);
  useEffect(()=>{if(!isRunning(state))return;const timer=setInterval(()=>void loadState(),500);return()=>clearInterval(timer);},[state?.operation?.status]);
  async function persist(patch:Partial<UI>){
    if(!current.current)return;
    if((patch.screen&&patch.screen!==current.current.ui.screen)||patch.filters!==undefined||patch.analyticsFilters!==undefined||patch.page!==undefined||patch.sort!==undefined)closeEvent();
    uiEpoch.current++;
    const optimistic={...current.current,ui:{...current.current.ui,...patch}};current.current=optimistic;setState(optimistic);
    uiQueue.current=uiQueue.current.then(async()=>{await request('/api/ui',{method:'PATCH',body:JSON.stringify(patch)});}).catch(e=>{setError(e as ErrorInfo);});
    await uiQueue.current;
  }
  function clearEditor(){setEditor(null);setOriginal(null);setSaveError(null);}
  function leave(action:()=>void){if(busy&&editor)return;if(dirty){setConfirmLeave(()=>()=>{clearEditor();setConfirmLeave(null);action();});}else{clearEditor();action();}}
  function closeEvent(){eventSequence.current++;setSelected(null);}
  function openEvent(id:string){
    const seq=++eventSequence.current;
    void request<NmsEvent>('/api/events/'+encodeURIComponent(id))
      .then(event=>{if(eventSequence.current===seq)setSelected(event);})
      .catch(e=>{if(eventSequence.current===seq)setError(e as ErrorInfo);});
  }
  function navigate(screen:UI['screen']){leave(()=>{closeEvent();setError(null);void persist({screen});});}
  const ui=state?.ui;
  const filterKey=JSON.stringify(ui?.filters||{});
  const analyticsKey=JSON.stringify(ui?.analyticsFilters||{});
  useEffect(()=>{
    if(!ui||!['dashboards','events'].includes(ui.screen))return;
    const seq=++sequence.current;setLoading(true);setError(null);
    const query=new URLSearchParams({filters:JSON.stringify(ui.screen==='dashboards'?globalFilters(ui.analyticsFilters):ui.filters),page:String(ui.page),sort:ui.sort,tab:ui.tab});
    const endpoint=ui.screen==='dashboards'?'/api/dashboard':'/api/events';
    request<Dashboard|EventPage>(`${endpoint}?${query}`).then(data=>{if(sequence.current!==seq)return;if(ui.screen==='dashboards')setDashboard(data as Dashboard);else setEvents(data as EventPage);}).catch(e=>{if(sequence.current===seq)setError(e as ErrorInfo);}).finally(()=>{if(sequence.current===seq){setLoading(false);void uiQueue.current.then(()=>loadState());}});
    return()=>{sequence.current++;};
  },[ui?.screen,ui?.tab,filterKey,analyticsKey,ui?.page,ui?.sort,reload]);
  function drill(filters:Filters){closeEvent();resetEventSearch();void persist({screen:'events',filters,page:1});}
  function resetEventSearch(){setEventSearchReset(value=>value+1);}
  function filterEventCell(event:NmsEvent,cell:EventCellField){
    if(!current.current)return;
    const result=applyEventCellFilter(current.current.ui.filters,event,cell);
    if(!result.value){setError({message:'Не удалось добавить фильтр.',fields:result.errors});return;}
    void persist({filters:result.value,page:1});
  }
  function changeEventSearch(value:string){
    const latest=current.current;
    if(!latest||latest.ui.screen!=='events')return;
    const query=value.trim();
    if(query===(latest.ui.filters.endpointSearch||''))return;
    const filters={...latest.ui.filters};
    if(query)filters.endpointSearch=query;else delete filters.endpointSearch;
    void persist({filters,page:1});
  }
  function changeGlobal(patch:Filters){if(!ui)return;const analyticsFilters={...ui.analyticsFilters,...patch};if(!analyticsFilters.deviceIds?.length)delete analyticsFilters.deviceIds;const filters={...ui.filters,...analyticsFilters};if(!analyticsFilters.deviceIds?.length)delete filters.deviceIds;void persist({analyticsFilters,filters,page:1});}
  function openRule(rule:Rule){eventSequence.current++;setEditor({...rule});setOriginal({...rule});setSaveError(null);}
  async function saveRule(){
    if(!state||!editor||busy||state.ui.role!=='admin')return;
    const validation=validateRule(editor);if(!validation.value){setSaveError({message:'Проверьте заполнение полей.',fields:validation.errors});return;}
    setBusy(true);setSaveError(null);
    try{await uiQueue.current;const next=await request<State>(`/api/rules/${encodeURIComponent(editor.id)}`,{method:'PUT',body:JSON.stringify({expectedVersion:state.policy.version,requestKey:crypto.randomUUID(),rule:editor})});setState(next);current.current=next;setEditor(null);setOriginal(null);closeEvent();await persist({screen:'rules'});setToast(next.policy.version===state.policy.version?'Изменений нет. Версия политики не изменена.':'Правило сохранено. Примените новую версию политики на устройствах.');}
    catch(e){setSaveError(e as ErrorInfo);}finally{setBusy(false);}
  }
  async function deploy(){if(!state||busy||state.ui.role!=='admin')return;setBusy(true);setError(null);try{await uiQueue.current;const next=await request<State>('/api/deploy',{method:'POST',body:JSON.stringify({expectedVersion:state.policy.version,requestKey:crypto.randomUUID()})});setState(next);setShowApply(false);setToast('Имитация применения запущена. Результат появится для каждого NGFW.');}catch(e){setError(e as ErrorInfo);}finally{setBusy(false);}}
  async function chooseScenario(scenario:Scenario){if(busy)return;setBusy(true);setError(null);try{await uiQueue.current;const next=await request<State>('/api/scenario',{method:'POST',body:JSON.stringify({scenario})});setState(next);setToast(scenario==='none'?'Искусственный сбой отключён.':'Сценарий выбран для следующего подходящего действия.');}catch(e){setError(e as ErrorInfo);}finally{setBusy(false);}}
  async function retryDeployment(){if(!state?.operation||busy||state.ui.role!=='admin'||state.operation.version!==state.policy.version||isRunning(state))return;setBusy(true);setError(null);try{await uiQueue.current;const next=await request<State>(`/api/deploy/${encodeURIComponent(state.operation.id)}/retry`,{method:'POST',body:'{}'});setState(next);setToast('Повтор запущен только для неуспешных устройств той же операции.');}catch(e){setError(e as ErrorInfo);}finally{setBusy(false);}}
  function reloadRule(){if(!editor)return;const ruleId=editor.id;leave(()=>{void loadState().then(next=>{const rule=next?.policy.rules.find(r=>r.id===ruleId);if(rule)openRule(rule);});});}
  async function download(path:string,filename:string){try{const res=await fetch(path);if(!res.ok){const data=await res.json();throw {message:data.message||data.error?.message||data.error||'Не удалось скачать файл.',requestId:data.requestId};}const url=URL.createObjectURL(await res.blob());const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(e instanceof TypeError?{message:'Нет связи с локальным сервером. Запустите приложение и повторите скачивание. Диагностика на диске указана в README.'}:e as ErrorInfo);}}
  return <Workspace state={state} fatal={fatal} error={error} dashboard={dashboard} events={events} loading={loading} selected={selected} editor={editor} saveError={saveError} busy={busy} showApply={showApply} release={release} toast={toast} search={search} confirmLeave={confirmLeave}
    loadState={loadState} persist={persist} navigate={navigate} onRole={role=>leave(()=>{void persist({role});})} changeGlobal={changeGlobal} drill={drill} openRule={openRule}
    openEvent={openEvent} closeEvent={closeEvent} eventSearchReset={eventSearchReset} resetEventSearch={resetEventSearch} changeEventSearch={changeEventSearch} filterEventCell={filterEventCell}
    edit={setEditor} closeEditor={()=>leave(()=>{})} saveRule={()=>void saveRule()} reloadRule={reloadRule} deploy={()=>void deploy()} retryDeployment={()=>void retryDeployment()} chooseScenario={scenario=>void chooseScenario(scenario)}
    setSearch={setSearch} setShowApply={setShowApply} clearToast={()=>setToast('')} refresh={()=>setReload(value=>value+1)}
    showRelease={()=>{void request('/api/release').then(setRelease).catch(e=>setError(e as ErrorInfo));}} closeRelease={()=>setRelease(null)} download={(path,name)=>void download(path,name)} cancelLeave={()=>setConfirmLeave(null)}/>;
}
