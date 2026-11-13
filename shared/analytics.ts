import { DEMO_END, DEMO_START, type DashboardData, type DashboardWidget, type EventFilters, type EventPage, type NmsEvent, type WidgetItem } from './types.js';
import { addressMatches, validateFilters } from './validation.js';

export function filterEvents(events: readonly NmsEvent[], filters: EventFilters = {}, sort: 'asc' | 'desc' = 'desc'): NmsEvent[] {
  const oneOf = (list: string[] | undefined, value: string) => !list?.length || list.includes(value);
  return events.filter(event =>
    (!filters.from || event.timestamp >= filters.from) && (!filters.to || event.timestamp < filters.to)
    && oneOf(filters.deviceIds,event.deviceId) && oneOf(filters.types,event.type)
    && (!filters.source || addressMatches(event.source,filters.source)) && (!filters.destination || addressMatches(event.destination,filters.destination))
    && (!filters.endpointSearch || event.source.includes(filters.endpointSearch) || event.destination.includes(filters.endpointSearch))
    && oneOf(filters.applications,event.application) && oneOf(filters.results,event.result) && oneOf(filters.ruleIds,event.ruleId)
    && oneOf(filters.severities,event.severity ?? 'none') && (!filters.detection || (event.detection ?? '').toLocaleLowerCase('ru').includes(filters.detection.toLocaleLowerCase('ru')))
    && (!filters.urlCategories?.length || (event.urlCategory !== undefined && filters.urlCategories.includes(event.urlCategory)))
  ).sort((a,b) => (sort === 'asc' ? 1 : -1) * a.timestamp.localeCompare(b.timestamp) || a.id.localeCompare(b.id));
}
export function paginate(events: NmsEvent[], page = 1): EventPage {
  const pageSize = 50, safePage = Math.max(1,Math.min(Math.ceil(events.length/pageSize)||1,Math.floor(page)));
  return {items:events.slice((safePage-1)*pageSize,safePage*pageSize),total:events.length,page:safePage,pageSize};
}
export function globalFilters(filters: EventFilters): EventFilters { return {from:filters.from ?? DEMO_START,to:filters.to ?? DEMO_END,...(filters.deviceIds?.length ? {deviceIds:filters.deviceIds} : {})}; }
export function aggregateDashboard(events: readonly NmsEvent[], kind: 'security'|'traffic', filters: EventFilters = {}): DashboardData {
  const global = globalFilters(filters), all = filterEvents(events,global);
  const base: EventFilters = {...global,types:kind === 'security' ? ['ips','antivirus','url'] : ['connection']};
  const subset = filterEvents(events,base);
  function group(id: string,title:string,getKey:(event:NmsEvent)=>string,getLabel:(key:string)=>string,drill:(key:string)=>Partial<EventFilters>,top=false):DashboardWidget {
    const counts = new Map<string,number>();
    for (const event of subset) {const key=getKey(event);counts.set(key,(counts.get(key)??0)+1);}
    let items:WidgetItem[] = [...counts].map(([key,value])=>({key,label:getLabel(key),value,filters:{...base,...drill(key)}}));
    items.sort((a,b)=>b.value-a.value || a.key.localeCompare(b.key));
    if(top) items=items.slice(0,5);
    return {id,title,unit:kind==='security'?'событий защиты':'соединений',items};
  }
  const day = 24*60*60*1000, start=Date.parse(DEMO_START);
  const time: DashboardWidget = {id:'timeline',title:kind==='security'?'События защиты по дням':'Соединения по дням',unit:kind==='security'?'событий защиты':'соединений',items:[]};
  for(let index=0;index<7;index++) {
    const from=new Date(Math.max(start+index*day,Date.parse(global.from!))).toISOString();
    const to=new Date(Math.min(start+(index+1)*day,Date.parse(global.to!))).toISOString();
    if(from>=to)continue;
    const drill={...base,from,to};
    time.items.push({key:String(index),label:new Date(from).toLocaleDateString('ru-RU',{day:'2-digit',month:'short',timeZone:'Europe/Moscow'}),value:filterEvents(subset,drill).length,filters:drill});
  }
  const resultLabels: Record<string,string> = {allowed:'Разрешено',blocked:'Заблокировано',detected:'Обнаружено'};
  const severityLabels: Record<string,string> = {critical:'Критическая',high:'Высокая',medium:'Средняя',low:'Низкая',none:'Опасность не указана'};
  const results=group('results',kind==='security'?'Результаты обработки событий защиты':'Результаты обработки соединений',event=>event.result,key=>resultLabels[key],key=>({results:[key as NmsEvent['result']]}));
  const widgets=kind==='security'?[time,group('severity','События защиты по опасности',event=>event.severity??'none',key=>severityLabels[key],key=>({severities:[key as NonNullable<EventFilters['severities']>[number]]})),group('sources','Топ-5 источников · события защиты',event=>event.source,key=>key,key=>({source:key}),true),results]
    :[results,time,group('applications','Топ-5 приложений · соединения',event=>event.application,key=>key,key=>({applications:[key]}),true),group('rules','Топ-5 правил · соединения',event=>event.ruleId,key=>subset.find(event=>event.ruleId===key)!.ruleSnapshot.name,key=>({ruleIds:[key]}),true)];
  return {kind,total:subset.length,connectionCount:all.filter(event=>event.type==='connection').length,protectionCount:all.filter(event=>event.type!=='connection').length,blockedCount:subset.filter(event=>event.result==='blocked').length,widgets};
}
const csvCell = (value: unknown) => {
  let text = value == null ? '' : String(value);
  if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g,'""')}"`;
};
export function eventsToCsv(events: readonly NmsEvent[]): string {
  const columns = ['id','timestamp_UTC','type','device','connectionId','source','sourcePort','destination','destinationPort','protocol','application','result','mechanism','severity','ruleId','historicalRuleName','historicalRuleAction','historicalPolicyVersion','detection','fileName','url','urlCategory'];
  return '\uFEFF'+[columns.map(csvCell).join(';'),...events.map(event=>[event.id,event.timestamp,event.type,event.deviceId,event.connectionId,event.source,event.sourcePort,event.destination,event.destinationPort,event.protocol,event.application,event.result,event.mechanism,event.severity,event.ruleId,event.ruleSnapshot.name,event.ruleSnapshot.action,event.policyVersion,event.detection,event.fileName,event.url,event.urlCategory].map(csvCell).join(';'))].join('\r\n')+'\r\n';
}
export { validateFilters };
