import express, {type Request, type Response, type NextFunction} from 'express';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createDomain, DomainError } from './domain.js';
import { Diagnostics } from './diagnostics.js';
import { release, releaseVersion, projectRoot } from './release.js';
import type {EventFilters,NmsEvent} from '../shared/types.js';

export function createApplication(options:{diagnosticsDir?:string;fullDataset?:boolean;deploymentDelayMs?:number}={}) {
  const diagnostics = new Diagnostics(options.diagnosticsDir || join(process.env.LOCALAPPDATA || homedir(),'KasperskyNMSPrototype','diagnostics'));
  const domain = createDomain({fullDataset:options.fullDataset??true,deploymentDelayMs:options.deploymentDelayMs??2000,onAction:a=>diagnostics.record(a)});
  const app=express();
  app.disable('x-powered-by');
  app.use((req,res,next)=>{
    res.locals.requestId=randomUUID();
    res.setHeader('X-Request-Id',res.locals.requestId);
    res.setHeader('X-Run-Id',diagnostics.runId);
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'");
    const origin=req.headers.origin;
    if(origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {res.status(403).json({message:'Разрешён только локальный интерфейс.',requestId:res.locals.requestId});return;}
    next();
  });
  app.use(express.json({limit:'32kb'}));
  const state=()=>({...domain.getState(),runId:diagnostics.runId,releaseVersion,diagnostics:{persistent:diagnostics.persistent},release});
  const filters=(req:Request):EventFilters=>{
    if(!req.query.filters) return domain.state.ui.filters;
    try {const parsed=JSON.parse(String(req.query.filters)); if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)) throw Error();return parsed;} catch {throw new DomainError(400,'INVALID_FILTER','Неверный формат фильтров.');}
  };
  const failLoad=async(component:'events'|'dashboard')=>{
    const failure=domain.consumeLoadFailure(component);
    if(failure==='timeout') await new Promise(resolve=>setTimeout(resolve,5000));
    if(failure) throw new DomainError(failure.includes('timeout')?504:503,failure.includes('timeout')?'DEMO_TIMEOUT':'DEMO_LOAD_ERROR','Демонстрационный сбой загрузки. Нажмите «Повторить».');
  };
  app.get('/api/state',(_req,res)=>res.json(state()));
  app.get('/api/release',(_req,res)=>res.json(release));
  app.patch('/api/ui',(req,res)=>{domain.updatePreferences(req.body);res.json(state());});
  app.get('/api/events',async(req,res)=>{await failLoad('events');res.json(domain.queryEvents(filters(req),Number(req.query.page||domain.state.ui.page),req.query.sort==='asc'?'asc':req.query.sort==='desc'?'desc':domain.state.ui.sort));});
  app.get('/api/events/:id',(req,res)=>{const event=domain.getEvent(String(req.params.id));if(!event) throw new DomainError(404,'NOT_FOUND','Событие не найдено.');res.json(event);});
  app.get('/api/dashboard',async(req,res)=>{await failLoad('dashboard');res.json(domain.dashboard(req.query.tab==='traffic'?'traffic':'security',req.query.filters?filters(req):domain.state.ui.analyticsFilters));});
  app.get('/api/rules',(_req,res)=>res.json(domain.state.policy.rules));
  app.get('/api/rules/:id',(req,res)=>{const rule=domain.getRule(String(req.params.id));if(!rule) throw new DomainError(404,'NOT_FOUND','Правило не найдено.');res.json(rule);});
  app.put('/api/rules/:id',(req,res)=>{domain.saveRule(String(req.params.id),req.body.rule,req.body.expectedVersion,req.body.requestKey||res.locals.requestId,res.locals.requestId);res.json(state());});
  app.post('/api/deploy',(req,res)=>{
    if(req.body.expectedVersion!==undefined && req.body.expectedVersion!==domain.state.policy.version) throw new DomainError(409,'STALE_VERSION','Версия политики изменилась. Обновите данные.');
    domain.startDeployment(req.body.requestKey||res.locals.requestId,res.locals.requestId);res.json(state());
  });
  app.post('/api/deploy/:id/retry',(req,res)=>{domain.retryDeployment(String(req.params.id),res.locals.requestId);res.json(state());});
  app.post('/api/scenario',(req,res)=>{domain.setScenario(req.body.scenario,res.locals.requestId);res.json(state());});
  app.get('/api/events.csv',(req,res)=>{
    const csv=domain.exportCsv(filters(req),req.query.sort==='asc'?'asc':'desc');
    diagnostics.record({action:'csv.export',component:'events',requestId:res.locals.requestId});
    res.type('text/csv; charset=utf-8').attachment('nms-events.csv').send(csv);
  });
  app.get('/api/diagnostics',(_req,res)=>{diagnostics.record({action:'diagnostics.export',component:'diagnostics',requestId:res.locals.requestId});res.attachment('nms-diagnostics.json').json(diagnostics.export());});
  app.post('/api/client-error',(_req,res)=>{diagnostics.record({action:'ui.error',component:'ui',requestId:res.locals.requestId,errorCode:'CLIENT_ERROR',outcome:'error'});res.json({requestId:res.locals.requestId});});
  app.use('/api',(_req,res)=>res.status(404).json({message:'Метод API не найден.',requestId:res.locals.requestId}));
  app.use(express.static(join(projectRoot,'dist')));
  app.get('/',(_req,res)=>res.sendFile(join(projectRoot,'dist','index.html')));
  app.use((error:unknown,_req:Request,res:Response,_next:NextFunction)=>{
    const known=error instanceof DomainError;
    const malformed=error instanceof SyntaxError;
    const status=known?error.status:malformed?400:500;
    const code=known?error.code:malformed?'INVALID_REQUEST':'INTERNAL_ERROR';
    diagnostics.record({action:'request.error',component:'api',requestId:res.locals.requestId,errorCode:code,outcome:'error'});
    res.status(status).json({message:known?error.message:'Не удалось выполнить запрос. Проверьте введённые данные и повторите.',code,fields:known?error.fields:undefined,requestId:res.locals.requestId});
  });
  return {app,domain,diagnostics};
}
