import type { DomainState } from '../shared/types';
export type State = DomainState & {runId:string;releaseVersion:string;diagnostics?:{persistent?:boolean;warning?:string}};
export type ErrorInfo = {message:string;requestId?:string;fields?:Record<string,string>;code?:string};
export const labels:Record<string,string>={connection:'Соединение',ips:'IPS',antivirus:'Антивирус',url:'URL-фильтрация',allowed:'Разрешено',blocked:'Заблокировано',detected:'Обнаружено',allow:'Разрешить',deny:'Запретить',critical:'Критическая',high:'Высокая',medium:'Средняя',low:'Низкая',none:'Не указана',firewall:'Межсетевой экран',waiting:'Ожидание',applying:'Применяется',success:'Успешно',error:'Ошибка',applied:'Применено',partial:'Частично применено',any:'Любой'};
export const label=(value:string|null|undefined)=>value?(labels[value]||value):'—';
export const time=(value:string)=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(value));
export const number=(value:number)=>new Intl.NumberFormat('ru-RU').format(value);
