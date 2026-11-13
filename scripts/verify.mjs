import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Run after build. All server requests are local; no browser is automated here.
const projectRoot=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const reportPath=resolve(projectRoot,process.argv[2]||'docs/measurements.json');
const directory=await mkdtemp(join(os.tmpdir(),'nms-process-check-'));
const appUrl=pathToFileURL(join(projectRoot,'build/server/app.js')).href;
const serverSource=`import {createApplication} from ${JSON.stringify(appUrl)};
const {app,diagnostics}=createApplication({diagnosticsDir:process.argv[1],fullDataset:true,deploymentDelayMs:10});
const server=app.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port,runId:diagnostics.runId})));
process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
`;
const children=new Set();
async function launch(){
  const child=spawn(process.execPath,['--input-type=module','-e',serverSource,directory],{cwd:projectRoot,windowsHide:true,stdio:['ignore','pipe','pipe']});
  children.add(child);
  let errors='';child.stderr.on('data',value=>{errors+=value.toString();});
  const ready=await new Promise((resolveReady,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Child server not ready in 10 seconds')),10000);
    let output='';
    child.stdout.on('data',value=>{
      output+=value.toString();
      if(!output.includes('\n'))return;
      try{const info=JSON.parse(output.trim().split('\n')[0]);clearTimeout(timer);resolveReady(info);}catch(error){clearTimeout(timer);reject(error);}
    });
    child.on('error',error=>{clearTimeout(timer);reject(error);});
    child.once('exit',code=>{clearTimeout(timer);reject(new Error(`Child exited ${code}: ${errors}`));});
  });
  const url=`http://127.0.0.1:${ready.port}`;
  const request=async(path,method='GET',body)=>{
    const response=await fetch(url+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    const result=response.headers.get('Content-Type')?.includes('application/json')?await response.json():await response.text();
    assert.equal(response.status,200,`${method} ${path}: ${response.status}`);
    return result;
  };
  return {child,request,...ready};
}
async function stop(child){
  if(child.exitCode!==null||child.signalCode!==null){children.delete(child);return;}
  const exited=once(child,'exit');child.kill();await exited;children.delete(child);
}
async function sample(run,targetMs){
  const values=[];
  for(let count=0;count<10;count++){
    const start=performance.now();await run();values.push(Number((performance.now()-start).toFixed(2)));
  }
  const ordered=[...values].sort((a,b)=>a-b);
  return {samplesMs:values,medianMs:Number(((ordered[4]+ordered[5])/2).toFixed(2)),maximumMs:ordered[9],targetMs,underTarget:values.filter(value=>value<=targetMs).length};
}
async function inspectAssets(){
  const index=await readFile(join(projectRoot,'dist/index.html'),'utf8');
  const externals=[...index.matchAll(/(?:src|href)\s*=\s*["']((?:https?:)?\/\/[^"']+)/gi)].map(match=>match[1]);
  for(const filename of await readdir(join(projectRoot,'dist/assets'))){
    if(!/\.(css|js)$/.test(filename))continue;
    const content=await readFile(join(projectRoot,'dist/assets',filename),'utf8');
    const pattern=filename.endsWith('.css')?/url\(\s*["']?((?:https?:)?\/\/[^\s"')]+)/gi:/\b(?:fetch|WebSocket|EventSource)\(\s*["']((?:https?:)?\/\/[^"']+)/gi;
    for(const match of content.matchAll(pattern))externals.push(match[1]);
  }
  assert.deepEqual(externals,[],'External resource references found');
  return {externalResourceReferences:externals,scope:'Static HTML/CSS and literal network calls; not a browser network trace'};
}

try{
  const first=await launch();
  const baseline=await first.request('/api/state');
  const historical=await first.request('/api/events/conn-000001');
  const rule=await first.request(`/api/rules/${historical.ruleId}`);
  await first.request('/api/ui','PATCH',{role:'admin',screen:'events',filters:{types:['connection'],results:['blocked']}});
  await first.request(`/api/rules/${rule.id}`,'PUT',{expectedVersion:1,requestKey:'process-check-save',rule:{...rule,action:'allow'}});
  await first.request('/api/deploy','POST',{requestKey:'process-check-deploy',expectedVersion:2});
  let applied;
  for(let i=0;i<100;i++){
    applied=await first.request('/api/state');if(applied.operation.status!=='running')break;
    await new Promise(resolveWait=>setTimeout(resolveWait,10));
  }
  assert.equal(applied.operation.status,'applied');
  assert.equal(applied.policy.version,2);
  assert.ok(applied.devices.every(device=>device.appliedVersion===2));
  assert.deepEqual(await first.request('/api/events/conn-000001'),historical);
  assert.equal((await first.request('/api/state')).ui.role,'admin');
  await stop(first.child);

  const second=await launch();
  const reset=await second.request('/api/state');
  assert.notEqual(reset.runId,baseline.runId);
  assert.equal(reset.ui.role,'soc');assert.equal(reset.policy.version,1);
  assert.deepEqual(reset.ui.filters,baseline.ui.filters);
  assert.ok(reset.devices.every(device=>device.appliedVersion===1));
  assert.equal(reset.operation,null);
  const eventPage=await second.request('/api/events?filters={}');
  assert.equal(eventPage.total,10000);
  const countryEvent=await second.request('/api/events/conn-000001');
  assert.deepEqual(countryEvent.sourceGeo,{countryCode:'DE',source:'demo'});
  assert.deepEqual(countryEvent.destinationGeo,{countryCode:'US',source:'demo'});
  const flagAssets=[];
  for(const code of ['us','de','gb','fr','nl','jp']){
    const svg=await second.request(`/flags/${code}.svg`);
    assert.match(svg,/^<svg\s/,'Flag route must serve SVG, not the HTML fallback');
    assert.match(svg,/viewBox="0 0 16 12"/);
    assert.doesNotMatch(svg,/(?:href|src)=["']https?:/i);
    flagAssets.push(code);
  }
  const history=await second.request('/api/diagnostics');
  assert.equal(history.persistent,true);
  assert.equal(history.runs.length,2);

  const metrics={
    mainScreenPayload:await sample(async()=>{await second.request('/');await second.request('/api/state');await second.request('/api/dashboard?tab=security&filters={}');},3000),
    filter:await sample(()=>second.request('/api/events?filters='+encodeURIComponent(JSON.stringify({types:['ips'],deviceIds:['ngfw-1']}))),1000),
    page:await sample(()=>second.request('/api/events?filters={}&page=2'),1000),
    card:await sample(()=>second.request('/api/events/ips-000001'),1000),
    csv10000:await sample(async()=>{const csv=await second.request('/api/events.csv?filters={}');assert.equal(csv.trim().split('\r\n').length-1,10000);},3000)
  };
  const assets={...await inspectAssets(),flagAssets,flagScope:'Six local SVGs fetched over HTTP; country metadata on conn-000001 checked; hover rendering not tested'};
  const report={timestamp:new Date().toISOString(),releaseVersion:reset.releaseVersion,environment:{os:os.platform(),osRelease:os.release(),arch:os.arch(),cpu:os.cpus()[0].model,logicalProcessors:os.cpus().length,memoryGiB:Math.round(os.totalmem()/2**30),node:process.version,browser:null},processRestart:{passed:true,details:'Two separate Node child processes: save/apply in first; reset and prior diagnostics in second; F5 not simulated'},dataset:{events:10000,rules:reset.policy.rules.length,devices:reset.devices.length},measurementScope:'Loopback HTTP roundtrip and payload decoding after server ready; does not measure browser rendering or user interaction',metrics,assets,browserAcceptance:'UNVERIFIED'};
  await writeFile(reportPath,JSON.stringify(report,null,2)+'\n','utf8');
  console.log(JSON.stringify({report:reportPath,processRestart:'passed',releaseVersion:report.releaseVersion,metrics},null,2));
  await stop(second.child);
}finally{
  for(const child of children)await stop(child);
  await rm(directory,{recursive:true,force:true});
}
