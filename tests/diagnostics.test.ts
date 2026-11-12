import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { Diagnostics, MAX_DIAGNOSTIC_BYTES } from '../server/diagnostics.js';
import { DATASET_VERSION, type Scenario } from '../shared/types.js';

function sandbox() {
  const root=mkdtempSync(join(tmpdir(),'nms-diagnostics-test-'));
  return {root,clean:()=>{const target=resolve(root),boundary=resolve(tmpdir())+sep;assert.ok(target.startsWith(boundary)&&target.includes('nms-diagnostics-test-'));rmSync(target,{recursive:true,force:true});}};
}
test('diagnostic output never copies arbitrary product or secret strings into known fields',()=>{
  const temp=sandbox();try {
    const diagnostic=new Diagnostics(temp.root);
    const secrets=['192.0.2.10','demo-secret-token','https://secret.example.test/a','C:\\Users\\private-name\\file.txt'];
    for(const secret of secrets)diagnostic.record({action:secret,component:secret,requestId:secret,errorCode:secret,outcome:secret,operationId:secret,deviceId:secret});
    const exported=diagnostic.export(),text=JSON.stringify(exported);
    for(const secret of secrets)assert.equal(text.includes(secret),false);
    assert.equal(exported.partialHistory,false);
    for(const record of exported.runs.flatMap(run=>run.records)){
      for(const field of ['timestamp','action','component','requestId'])assert.equal(typeof record[field as keyof typeof record],'string');
      if(record.errorCode)assert.ok(record.details);
    }
    const requestId=randomUUID();diagnostic.record({action:'request.error',component:'api',requestId,errorCode:'VALIDATION',outcome:'error'});
    assert.equal(diagnostic.export().runs.at(-1)!.records.at(-1)!.requestId,requestId);
  }finally{temp.clean();}
});

test('four startups retain current and two previous runs and leave unrelated files untouched',()=>{
  const temp=sandbox();try {
    writeFileSync(join(temp.root,'unrelated.txt'),'keep');writeFileSync(join(temp.root,'nms-not-owned.jsonl'),'keep');
    const runs=Array.from({length:4},()=>new Diagnostics(temp.root));
    const exported=runs[3].export(),ids=exported.runs.map(run=>run.runId);
    assert.equal(exported.runs.length,3);assert.equal(exported.partialHistory,false);
    assert.deepEqual(ids,runs.slice(1).map(run=>run.runId));assert.equal(ids.includes(runs[0].runId),false);
    assert.equal(readdirSync(temp.root).filter(file=>/^nms-\d/.test(file)).length,3);
    assert.equal(readFileSync(join(temp.root,'unrelated.txt'),'utf8'),'keep');
    assert.equal(readFileSync(join(temp.root,'nms-not-owned.jsonl'),'utf8'),'keep');
  }finally{temp.clean();}
});

test('malformed and unsupported historical records are skipped with explicit safe warning',()=>{
  const temp=sandbox();try {
    const previous=new Diagnostics(temp.root),valid=previous.records[0];
    const file=join(temp.root,readdirSync(temp.root)[0]);
    const invalid=[{...valid,action:123},{...valid,component:'192.0.2.10'},{...valid,requestId:'demo-secret-token'},{...valid,schemaVersion:2},{...valid,deviceId:'192.0.2.10'}];
    appendFileSync(file,'not-json\n'+invalid.map(record=>JSON.stringify(record)).join('\n')+'\n');
    // Unknown extra keys and old unsafe details must be ignored, not echoed.
    appendFileSync(file,JSON.stringify({...valid,requestId:randomUUID(),extra:'demo-secret-token',details:{stack:'192.0.2.10'}})+'\n');
    const current=new Diagnostics(temp.root),exported=current.export();
    assert.equal(exported.partialHistory,true);assert.equal(exported.skippedRecords,6);
    assert.equal(exported.runs[0].records.length,2);assert.equal(exported.warnings[0].action,'history.partial');
    assert.equal(exported.warnings[0].details?.code,'HISTORY_PARTIAL');
    assert.equal(JSON.stringify(exported).includes('demo-secret-token'),false);assert.equal(JSON.stringify(exported).includes('192.0.2.10'),false);
  }finally{temp.clean();}
});

test('bounded log keeps newest whole records and marks truncation',()=>{
  const temp=sandbox();try {
    assert.equal(MAX_DIAGNOSTIC_BYTES,5*1024*1024);
    const diagnostic=new Diagnostics(temp.root,{maxBytes:4096});
    let last='';for(let index=0;index<40;index++){last=randomUUID();diagnostic.record({action:'rule.save',component:'policy',requestId:last,policyVersion:index+1});}
    const file=join(temp.root,readdirSync(temp.root)[0]),text=readFileSync(file,'utf8');
    assert.ok(statSync(file).size<=4096);
    const records=text.trim().split('\n').map(line=>JSON.parse(line));
    assert.equal(records.at(-1).requestId,last);assert.ok(records.some(record=>record.action==='history.truncated'));
    assert.equal(diagnostic.export().partialHistory,false);
  }finally{temp.clean();}
});

test('oversized previous files read only bounded tail and export at most three runs',()=>{
  const temp=sandbox();try {
    const previous=new Diagnostics(temp.root),valid=previous.records[0];
    const file=join(temp.root,readdirSync(temp.root)[0]);
    const newest={...valid,requestId:randomUUID()};
    writeFileSync(file,'x'.repeat(MAX_DIAGNOSTIC_BYTES+100)+'\n'+JSON.stringify(newest)+'\n');
    const current=new Diagnostics(temp.root),exported=current.export();
    assert.equal(exported.partialHistory,true);assert.equal(exported.oversizedRuns,1);
    assert.equal(exported.runs[0].records.length,1);assert.equal(exported.runs[0].records[0].requestId,newest.requestId);
    // An unexpected extra owned history cannot make the export unbounded.
    for(let index=0;index<4;index++){const runId=randomUUID();writeFileSync(join(temp.root,`nms-${Date.now()+10+index}-${runId}.jsonl`),JSON.stringify({...valid,runId})+'\n');}
    const capped=current.export();assert.equal(capped.runs.length,3);assert.ok(capped.skippedRuns>=3);assert.equal(capped.runs.at(-1)!.runId,current.runId);
  }finally{temp.clean();}
});

test('unavailable directory and write failure preserve current memory with honest status',()=>{
  const temp=sandbox();try {
    const file=join(temp.root,'file-not-directory');writeFileSync(file,'blocked');
    const unavailable=new Diagnostics(file);assert.equal(unavailable.persistent,false);
    const exported=unavailable.export();assert.equal(exported.persistent,false);assert.equal(exported.partialHistory,true);assert.ok(exported.runs[0].records.length);
    const directory=join(temp.root,'history');mkdirSync(directory);
    const diagnostic=new Diagnostics(directory),logFile=join(directory,readdirSync(directory)[0]);
    // Replace only this test's owned file with a directory to force append/read failure.
    rmSync(logFile);mkdirSync(logFile);
    const requestId=randomUUID();diagnostic.record({action:'request.error',component:'api',requestId,errorCode:'INVALID_REQUEST'});
    assert.equal(diagnostic.persistent,false);
    const fallback=diagnostic.export();assert.equal(fallback.partialHistory,true);assert.equal(fallback.runs.at(-1)!.records.at(-1)!.requestId,requestId);
  }finally{temp.clean();}
});

test('reproduction metadata is controlled and older records remain readable',()=>{
  const temp=sandbox();try {
    const previous=new Diagnostics(temp.root);
    previous.record({action:'scenario.select',component:'demo',requestId:randomUUID(),scenarioCode:'ngfw3-offline'});
    const requestId=randomUUID();
    const hostile={action:'scenario.select',component:'demo',requestId,scenarioCode:'demo-secret-token' as Scenario,datasetVersion:'demo-secret-token'};
    previous.record(hostile);
    const result=previous.export();assert.equal(result.datasetVersion,DATASET_VERSION);
    assert.ok(result.runs[0].records.every(record=>record.datasetVersion===DATASET_VERSION));
    assert.equal(result.runs[0].records.find(record=>record.action==='scenario.select')!.scenarioCode,'ngfw3-offline');
    assert.equal(result.runs[0].records.find(record=>record.requestId===requestId)!.scenarioCode,undefined);
    const file=join(temp.root,readdirSync(temp.root)[0]),base=previous.records[0];
    appendFileSync(file,[{...base,datasetVersion:undefined},{...base,datasetVersion:Number(DATASET_VERSION)},{...base,datasetVersion:'demo-secret-token'},{...base,scenarioCode:'192.0.2.10'}].map(record=>JSON.stringify(record)).join('\n')+'\n');
    const current=new Diagnostics(temp.root),history=current.export();
    assert.equal(history.skippedRecords,2);assert.equal(history.runs[0].records.length,5);
    assert.equal(JSON.stringify(history).includes('demo-secret-token'),false);assert.equal(JSON.stringify(history).includes('192.0.2.10'),false);
  }finally{temp.clean();}
});
