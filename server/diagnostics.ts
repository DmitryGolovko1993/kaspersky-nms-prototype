import { randomUUID } from 'node:crypto';
import { appendFileSync, closeSync, fstatSync, mkdirSync, openSync, readdirSync, readSync, writeFileSync, unlinkSync } from 'node:fs';
import { basename, join } from 'node:path';
import { releaseVersion } from './release.js';
import { DATASET_VERSION, type Scenario } from '../shared/types.js';

export const MAX_DIAGNOSTIC_BYTES = 5 * 1024 * 1024;
let lastRunFileTime=0;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const OWN_FILE = /^nms-\d{13}-[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.jsonl$/i;
const ACTIONS = new Set(['startup','shutdown','rule.save','deployment.start','deployment.target','deployment.finish','deployment.retry','scenario.select','csv.export','diagnostics.export','ui.error','request.error','history.truncated','history.partial','diagnostics.redacted']);
const COMPONENTS = new Set(['server','policy','deployment','demo','ui','events','dashboard','diagnostics','api']);
const OUTCOMES = new Set(['success','error','started','truncated','partial']);
const LEVELS = new Set(['info','warning','error']);
const SCENARIOS = new Set(['none','deployment-fail','ngfw3-offline','events-error','events-timeout','dashboard-error','dashboard-timeout']);
const ERROR_CODES = new Set(['ROLE_FORBIDDEN','DEPLOYMENT_RUNNING','VALIDATION','NOT_FOUND','REQUEST_CONFLICT','STALE_VERSION','STALE_OPERATION','NO_FAILED_TARGETS','DEVICE_UNAVAILABLE','DEMO_APPLY_FAILED','APPLY_INCOMPLETE','INVALID_FILTER','DEMO_TIMEOUT','DEMO_LOAD_ERROR','CLIENT_ERROR','INVALID_REQUEST','INTERNAL_ERROR','HISTORY_PARTIAL','HISTORY_TRUNCATED','INPUT_REDACTED']);
interface RecordInput { action:string; component:string; requestId:string; outcome?:string; errorCode?:string; durationMs?:number; policyVersion?:number; operationId?:string; deviceId?:string; scenarioCode?:Scenario; }
interface SafeRecord {
  schemaVersion:1;releaseVersion:string;runId:string;timestamp:string;action:string;component:string;requestId:string;level:string;outcome:string;
  errorCode?:string;durationMs?:number;policyVersion?:number;operationId?:string;deviceId?:string;datasetVersion?:string;scenarioCode?:Scenario;
  details?:{stage:string;code:string;retryable:boolean};
}
const member = (set:Set<string>,value:unknown):value is string => typeof value==='string'&&set.has(value);
const uuid = (value:unknown):value is string => typeof value==='string'&&UUID.test(value);
const finitePositive = (value:unknown):value is number => typeof value==='number'&&Number.isFinite(value)&&value>=0;
const details = (component:string,code:string) => ({stage:component,code,retryable:!['ROLE_FORBIDDEN','VALIDATION','INVALID_REQUEST','STALE_VERSION','STALE_OPERATION'].includes(code)});

// Historical records are untrusted input. Unknown extension fields are ignored;
// malformed known fields reject the record instead of copying arbitrary strings.
function readRecord(value:unknown):SafeRecord|null {
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const raw=value as Record<string,unknown>;
  if(raw.schemaVersion!==1||typeof raw.releaseVersion!=='string'||!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(raw.releaseVersion)
    ||!uuid(raw.runId)||!uuid(raw.requestId)||typeof raw.timestamp!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(raw.timestamp)||!Number.isFinite(Date.parse(raw.timestamp))
    ||!member(ACTIONS,raw.action)||!member(COMPONENTS,raw.component)||!member(LEVELS,raw.level)||!member(OUTCOMES,raw.outcome))return null;
  const safe:SafeRecord={schemaVersion:1,releaseVersion:raw.releaseVersion,runId:raw.runId,timestamp:raw.timestamp,action:raw.action,component:raw.component,requestId:raw.requestId,level:raw.level,outcome:raw.outcome};
  if(raw.errorCode!==undefined){if(!member(ERROR_CODES,raw.errorCode))return null;safe.errorCode=raw.errorCode;safe.details=details(safe.component,raw.errorCode);}
  if(raw.level==='error'&&!safe.errorCode)return null;
  if(raw.durationMs!==undefined){if(!finitePositive(raw.durationMs))return null;safe.durationMs=raw.durationMs;}
  if(raw.policyVersion!==undefined){if(!Number.isSafeInteger(raw.policyVersion)||Number(raw.policyVersion)<1)return null;safe.policyVersion=Number(raw.policyVersion);}
  if(raw.operationId!==undefined){if(!uuid(raw.operationId))return null;safe.operationId=raw.operationId;}
  if(raw.deviceId!==undefined){if(typeof raw.deviceId!=='string'||!/^ngfw-[123]$/.test(raw.deviceId))return null;safe.deviceId=raw.deviceId;}
  if(raw.datasetVersion!==undefined){if(raw.datasetVersion!==DATASET_VERSION&&raw.datasetVersion!==Number(DATASET_VERSION))return null;safe.datasetVersion=DATASET_VERSION;}
  if(raw.scenarioCode!==undefined){if(!member(SCENARIOS,raw.scenarioCode))return null;safe.scenarioCode=raw.scenarioCode as Scenario;}
  return safe;
}

export class Diagnostics {
  readonly runId=randomUUID();persistent=true;partialHistory=false;
  private filename:string;private entries:SafeRecord[]=[];private lines:string[]=[];private byteCount=0;private maxBytes:number;
  get records():SafeRecord[] {return structuredClone(this.entries);}
  constructor(public directory:string,options:{maxBytes?:number}={}) {
    this.maxBytes=Math.max(2048,Math.min(MAX_DIAGNOSTIC_BYTES,Math.floor(Number.isFinite(options.maxBytes)?options.maxBytes!:MAX_DIAGNOSTIC_BYTES)));
    lastRunFileTime=Math.max(Date.now(),lastRunFileTime+1);
    this.filename=join(directory,`nms-${lastRunFileTime}-${this.runId}.jsonl`);
    try {
      mkdirSync(directory,{recursive:true});
      const files=readdirSync(directory).filter(name=>OWN_FILE.test(name)).sort();
      for(const old of files.slice(0,Math.max(0,files.length-2)))unlinkSync(join(directory,old));
      writeFileSync(this.filename,'','utf8');
    } catch {this.persistent=false;}
    this.record({action:'startup',component:'server',requestId:randomUUID(),outcome:'success'});
  }
  private makeRecord(input:RecordInput):SafeRecord {
    const component=member(COMPONENTS,input.component)?input.component:'diagnostics';
    const safe:SafeRecord={schemaVersion:1,releaseVersion,datasetVersion:DATASET_VERSION,runId:this.runId,timestamp:new Date().toISOString(),action:member(ACTIONS,input.action)?input.action:'diagnostics.redacted',component,requestId:uuid(input.requestId)?input.requestId:randomUUID(),level:input.errorCode?'error':'info',outcome:member(OUTCOMES,input.outcome)?input.outcome:'success'};
    if(input.errorCode){safe.errorCode=member(ERROR_CODES,input.errorCode)?input.errorCode:'INPUT_REDACTED';safe.details=details(component,safe.errorCode);}
    if(finitePositive(input.durationMs))safe.durationMs=input.durationMs;
    if(Number.isSafeInteger(input.policyVersion)&&Number(input.policyVersion)>0)safe.policyVersion=input.policyVersion;
    if(uuid(input.operationId))safe.operationId=input.operationId;
    if(typeof input.deviceId==='string'&&/^ngfw-[123]$/.test(input.deviceId))safe.deviceId=input.deviceId;
    if(member(SCENARIOS,input.scenarioCode))safe.scenarioCode=input.scenarioCode as Scenario;
    return safe;
  }
  record(input:RecordInput):void {
    const safe=this.makeRecord(input),line=JSON.stringify(safe)+'\n';
    this.entries.push(safe);this.lines.push(line);this.byteCount+=Buffer.byteLength(line);
    let truncated=false;
    if(this.byteCount>this.maxBytes){
      truncated=true;
      const marker=this.makeRecord({action:'history.truncated',component:'diagnostics',requestId:randomUUID(),outcome:'truncated'});marker.level='warning';
      const markerLine=JSON.stringify(marker)+'\n',markerSize=Buffer.byteLength(markerLine);
      while(this.entries.length>1&&this.byteCount+markerSize>this.maxBytes){this.entries.shift();this.byteCount-=Buffer.byteLength(this.lines.shift()!);}
      this.entries.unshift(marker);this.lines.unshift(markerLine);this.byteCount+=markerSize;
    }
    if(this.persistent){try{if(truncated)writeFileSync(this.filename,this.lines.join(''),'utf8');else appendFileSync(this.filename,line,'utf8');}catch{this.persistent=false;}}
  }
  export() {
    const runs:{runId:string;releaseVersions:string[];records:SafeRecord[]}[]=[];
    let skippedRecords=0,skippedRuns=0,oversizedRuns=0;this.partialHistory=false;
    let files:string[]=[];
    try {files=readdirSync(this.directory).filter(name=>OWN_FILE.test(name)).sort();}
    catch {this.partialHistory=true;skippedRuns++;}
    const currentName=basename(this.filename),history=files.filter(name=>name!==currentName);
    if(history.length>2){this.partialHistory=true;skippedRuns+=history.length-2;}
    // Also inspect the current file to report corruption; current memory remains authoritative.
    const selected=[...history.slice(-2),...(files.includes(currentName)?[currentName]:[])];
    if(this.persistent&&!files.includes(currentName)){this.partialHistory=true;skippedRuns++;}
    for(const file of selected){
      const records:SafeRecord[]=[];let descriptor:number|undefined;
      try {
        descriptor=openSync(join(this.directory,file),'r');
        const info=fstatSync(descriptor);if(!info.isFile())throw new Error('INVALID_HISTORY_FILE');
        const size=info.size,start=Math.max(0,size-this.maxBytes),buffer=Buffer.alloc(Math.min(size,this.maxBytes));
        let offset=0;while(offset<buffer.length){const count=readSync(descriptor,buffer,offset,buffer.length-offset,start+offset);if(!count)break;offset+=count;}
        let content=buffer.subarray(0,offset).toString('utf8');
        if(start>0){this.partialHistory=true;oversizedRuns++;const firstNewline=content.indexOf('\n');content=firstNewline<0?'':content.slice(firstNewline+1);}
        const expectedRun=file.slice(18,-6);
        for(const line of content.split('\n').filter(Boolean)) {
          let record:SafeRecord|null=null;
          try {record=readRecord(JSON.parse(line));}catch{/* A malformed line never exposes its contents. */}
          if(!record||record.runId!==expectedRun){this.partialHistory=true;skippedRecords++;continue;}
          records.push(record);
        }
        if(file!==currentName)runs.push({runId:expectedRun,releaseVersions:[...new Set(records.map(record=>record.releaseVersion))],records});
      }catch{this.partialHistory=true;skippedRuns++;}
      finally{if(descriptor!==undefined){try{closeSync(descriptor);}catch{this.partialHistory=true;}}}
    }
    runs.push({runId:this.runId,releaseVersions:[releaseVersion],records:this.records});
    const warnings:SafeRecord[]=[];
    if(this.partialHistory){const warning=this.makeRecord({action:'history.partial',component:'diagnostics',requestId:randomUUID(),outcome:'partial',errorCode:'HISTORY_PARTIAL'});warning.level='warning';warnings.push(warning);}
    return {schemaVersion:1,releaseVersion,datasetVersion:DATASET_VERSION,currentRunId:this.runId,persistent:this.persistent,partialHistory:this.partialHistory,skippedRecords,skippedRuns,oversizedRuns,warnings,runs};
  }
}
