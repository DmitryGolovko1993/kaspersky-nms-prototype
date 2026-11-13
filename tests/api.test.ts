import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApplication } from '../server/app.js';
import { createFixtures } from '../shared/fixtures.js';
import { STORY_ADMIN_EVENT, STORY_SOC_EVENT, type NmsEvent, type DomainState } from '../shared/types.js';

async function withApi(run: (request: (path: string, method?: string, body?: unknown) => Promise<{status:number;body:any;requestId:string|null}>) => Promise<void>,options:{fullDataset?:boolean;deploymentDelayMs?:number}={}) {
  const directory = mkdtempSync(join(tmpdir(),'nms-api-test-'));
  const {app,domain} = createApplication({diagnosticsDir:directory,fullDataset:false,deploymentDelayMs:5,...options});
  const server = app.listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const address=server.address();
  assert.ok(address&&typeof address!=='string');
  const request=async(path:string,method='GET',body?:unknown)=>{
    const response=await fetch(`http://127.0.0.1:${address.port}${path}`,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    const value=response.headers.get('Content-Type')?.includes('application/json')?await response.json():await response.text();
    return {status:response.status,body:value,requestId:response.headers.get('X-Request-Id')};
  };
  try {await run(request);} finally {
    domain.dispose();server.closeAllConnections();
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    rmSync(directory,{recursive:true,force:true});
  }
}

test('HTTP endpoint search is applied before pagination, shared by CSV and persisted without changing analytics context',async()=>{
  await withApi(async request=>{
    const initial=(await request('/api/state')).body;
    const filters={...initial.ui.filters,endpointSearch:'  192.0.2.1  ',source:'10.20.0.0/16',types:['connection'],deviceIds:['ngfw-1']};
    const saved=await request('/api/ui','PATCH',{screen:'events',filters,page:1,sort:'asc'});
    assert.equal(saved.status,200);
    assert.equal(saved.body.ui.filters.endpointSearch,'192.0.2.1');
    assert.deepEqual(saved.body.ui.analyticsFilters,initial.ui.analyticsFilters);
    const expected=createFixtures(true).events.filter(event=>event.type==='connection'&&event.deviceId==='ngfw-1'&&
      (event.source.includes('192.0.2.1')||event.destination.includes('192.0.2.1')))
      .sort((a,b)=>a.timestamp.localeCompare(b.timestamp)||a.id.localeCompare(b.id));
    assert.ok(expected.length>50);
    const query=encodeURIComponent(JSON.stringify(filters));
    const collected:NmsEvent[]=[];
    for(let page=1;page<=Math.ceil(expected.length/50);page++){
      const response=await request(`/api/events?filters=${query}&page=${page}&sort=asc`);
      assert.equal(response.status,200);
      assert.equal(response.body.total,expected.length);
      assert.equal(response.body.page,page);
      assert.equal(response.body.items.length,Math.min(50,expected.length-(page-1)*50));
      collected.push(...response.body.items);
    }
    assert.deepEqual(collected.map(event=>event.id),expected.map(event=>event.id));
    const persisted=await request('/api/events');
    assert.equal(persisted.body.total,expected.length);
    assert.deepEqual(persisted.body.items.map((event:NmsEvent)=>event.id),expected.slice(0,50).map(event=>event.id));
    for(const path of [`/api/events.csv?filters=${query}&sort=asc`,'/api/events.csv?sort=asc']){
      const response=await request(path);
      assert.equal(response.status,200);
      const lines=(response.body as string).trimEnd().split('\r\n').slice(1);
      assert.deepEqual(lines.map(line=>/^"([^"]+)";/.exec(line)?.[1]),expected.map(event=>event.id));
    }
    const absent=await request(`/api/events?filters=${encodeURIComponent(JSON.stringify({endpointSearch:'203.0.113.'}))}`);
    assert.equal(absent.body.total,0);
    assert.deepEqual(absent.body.items,[]);
    const invalid=encodeURIComponent(JSON.stringify({endpointSearch:['192.0.2.1']}));
    assert.equal((await request(`/api/events?filters=${invalid}`)).status,400);
    assert.equal((await request(`/api/events.csv?filters=${invalid}`)).status,400);
    assert.equal((await request('/api/ui','PATCH',{filters:{endpointSearch:null}})).status,400);
    assert.equal((await request('/api/state')).body.ui.filters.endpointSearch,'192.0.2.1');
    const cleared=await request('/api/ui','PATCH',{filters:{...saved.body.ui.filters,endpointSearch:'  '}});
    assert.equal(cleared.status,200);
    assert.equal(cleared.body.ui.filters.endpointSearch,undefined);
    assert.deepEqual(cleared.body.ui.analyticsFilters,initial.ui.analyticsFilters);
    assert.ok((await request('/api/events')).body.total>expected.length);
  },{fullDataset:true});
});

test('HTTP SOC story preserves rule/IPS distinction and blocks mutation',async()=>{
  await withApi(async request=>{
    const initial=await request('/api/state');
    assert.equal(initial.status,200);
    assert.equal(initial.body.ui.role,'soc');
    const story=await request(`/api/events/${STORY_SOC_EVENT}`);
    assert.equal(story.status,200);
    const event=story.body as NmsEvent;
    assert.equal(event.type,'ips');
    assert.equal(event.result,'blocked');
    assert.equal(event.mechanism,'ips');
    assert.equal(event.ruleSnapshot.action,'allow');
    const connection=(await request(`/api/events/${event.connectionId}`)).body;
    assert.equal(connection.result,'blocked');
    assert.equal(connection.ruleId,event.ruleId);
    const rule=(await request(`/api/rules/${event.ruleId}`)).body;
    const denied=await request(`/api/rules/${rule.id}`,'PUT',{expectedVersion:1,requestKey:'soc-test',rule:{...rule,name:'Not allowed'}});
    assert.equal(denied.status,403);
    assert.equal(denied.body.requestId,denied.requestId);
    assert.equal((await request('/api/deploy','POST',{})).status,403);
    assert.deepEqual((await request('/api/state')).body.policy,initial.body.policy);
    const diagnostics=(await request('/api/diagnostics')).body;
    const records=diagnostics.runs.flatMap((run:any)=>run.records);
    assert.ok(records.some((record:any)=>record.requestId===denied.requestId&&record.errorCode==='ROLE_FORBIDDEN'));
    assert.ok(records.every((record:any)=>record.releaseVersion===initial.body.releaseVersion));
  });
});

test('HTTP full dataset, eight widgets and complete CSV use identical drilldown filters',async()=>{
  await withApi(async request=>{
    const initial=(await request('/api/state')).body;
    assert.equal(initial.policy.rules.length,100);
    assert.equal(initial.devices.length,3);
    const all=(await request('/api/events?filters={}')).body;
    assert.equal(all.total,10000);
    assert.equal(all.items.length,50);
    const csv=(await request('/api/events.csv?filters={}')).body as string;
    assert.equal(csv.trim().split('\r\n').length-1,10000);
    const counts={connection:7000,ips:1200,antivirus:800,url:1000};
    for(const [type,count] of Object.entries(counts)){
      const filter=encodeURIComponent(JSON.stringify({types:[type]}));
      assert.equal((await request(`/api/events?filters=${filter}`)).body.total,count);
    }
    for(const tab of ['security','traffic']){
      const dashboard=(await request(`/api/dashboard?tab=${tab}&filters={}`)).body;
      assert.equal(dashboard.widgets.length,4);
      for(const widget of dashboard.widgets)for(const item of widget.items){
        const query=encodeURIComponent(JSON.stringify(item.filters));
        const events=(await request(`/api/events?filters=${query}`)).body;
        assert.equal(events.total,item.value,`${tab}/${widget.id}/${item.key}`);
        const exported=(await request(`/api/events.csv?filters=${query}`)).body as string;
        assert.equal(exported.trim().split('\r\n').length-1,item.value,`CSV ${widget.id}/${item.key}`);
      }
    }
    const empty=encodeURIComponent(JSON.stringify({source:'192.0.2.254'}));
    const emptyPage=(await request(`/api/events?filters=${empty}`)).body;
    assert.equal(emptyPage.total,0);
    assert.deepEqual(emptyPage.items,[]);
    const ips=(await request(`/api/events/${STORY_SOC_EVENT}`)).body;
    assert.ok(csv.includes(`"${ips.connectionId}"`));
  },{fullDataset:true});
});

test('HTTP partial deployment retries only failed target and rejects stale retry',async()=>{
  await withApi(async request=>{
    await request('/api/ui','PATCH',{role:'admin'});
    const story=(await request(`/api/events/${STORY_ADMIN_EVENT}`)).body;
    const rule=(await request(`/api/rules/${story.ruleId}`)).body;
    await request(`/api/rules/${rule.id}`,'PUT',{expectedVersion:1,requestKey:'partial-save',rule:{...rule,action:'allow'}});
    await request('/api/scenario','POST',{scenario:'ngfw3-offline'});
    const started=(await request('/api/deploy','POST',{requestKey:'partial-deploy',expectedVersion:2})).body;
    assert.equal((await request('/api/deploy','POST',{requestKey:'parallel',expectedVersion:2})).status,409);
    assert.equal((await request(`/api/rules/${rule.id}`,'PUT',{expectedVersion:2,requestKey:'during-apply',rule:{...rule,name:'Locked'}})).status,409);
    assert.equal((await request('/api/deploy','POST',{requestKey:'partial-deploy',expectedVersion:2})).body.operation.id,started.operation.id);
    const completed=async()=>{
      for(let i=0;i<100;i++){
        const state=(await request('/api/state')).body;
        if(state.operation.status!=='running')return state;
        await new Promise(resolve=>setTimeout(resolve,10));
      }
      assert.fail('Deployment did not complete');
    };
    const partial=await completed();
    assert.equal(partial.operation.status,'partial');
    assert.deepEqual(partial.devices.map((device:any)=>device.appliedVersion),[2,2,1]);
    const firstTwo=partial.operation.targets.slice(0,2);
    const retry=await request(`/api/deploy/${partial.operation.id}/retry`,'POST',{});
    assert.equal(retry.status,200);
    assert.deepEqual(retry.body.operation.targets.slice(0,2),firstTwo);
    const success=await completed();
    assert.equal(success.operation.id,partial.operation.id);
    assert.equal(success.policy.version,2);
    assert.deepEqual(success.devices.map((device:any)=>device.appliedVersion),[2,2,2]);
    await request('/api/scenario','POST',{scenario:'ngfw3-offline'});
    await request('/api/deploy','POST',{requestKey:'second-partial',expectedVersion:2});
    const secondPartial=await completed();
    await request(`/api/rules/${rule.id}`,'PUT',{expectedVersion:2,requestKey:'newer-save',rule:{...rule,name:'Current policy v3'}});
    const stale=await request(`/api/deploy/${secondPartial.operation.id}/retry`,'POST',{});
    assert.equal(stale.status,409);
    assert.equal(stale.body.code,'STALE_OPERATION');
  },{deploymentDelayMs:80});
});

test('HTTP failed deployment changes no device and one-shot retry succeeds',async()=>{
  await withApi(async request=>{
    await request('/api/ui','PATCH',{role:'admin'});
    const rule=(await request('/api/rules')).body[0];
    await request(`/api/rules/${rule.id}`,'PUT',{expectedVersion:1,requestKey:'fail-save',rule:{...rule,name:'Changed version'}});
    await request('/api/scenario','POST',{scenario:'deployment-fail'});
    await request('/api/deploy','POST',{requestKey:'fail-deploy',expectedVersion:2});
    await new Promise(resolve=>setTimeout(resolve,25));
    const failed=(await request('/api/state')).body;
    assert.equal(failed.operation.status,'failed');
    assert.deepEqual(failed.devices.map((device:any)=>device.appliedVersion),[1,1,1]);
    assert.equal(failed.scenario,'none');
    assert.ok(failed.operation.targets.every((target:any)=>target.errorCode==='DEMO_APPLY_FAILED'&&target.requestId));
    await request(`/api/deploy/${failed.operation.id}/retry`,'POST',{});
    await new Promise(resolve=>setTimeout(resolve,25));
    assert.equal((await request('/api/state')).body.operation.status,'applied');
  });
});

test('HTTP events/dashboard one-shot errors and actual five-second timeouts recover',async()=>{
  await withApi(async request=>{
    for(const component of ['events','dashboard'])for(const failure of ['error','timeout']){
      const scenario=`${component}-${failure}`;
      await request('/api/scenario','POST',{scenario});
      const started=performance.now();
      const failed=await request(`/api/${component}`);
      const elapsed=performance.now()-started;
      assert.equal(failed.status,failure==='timeout'?504:503);
      assert.equal(failed.body.requestId,failed.requestId);
      assert.equal(failed.body.code,failure==='timeout'?'DEMO_TIMEOUT':'DEMO_LOAD_ERROR');
      if(failure==='timeout')assert.ok(elapsed>=4900,`Timeout lasted only ${elapsed}ms`);
      const recovered=await request(`/api/${component}`);
      assert.equal(recovered.status,200);
      assert.ok(component==='events'?recovered.body.total>0:recovered.body.protectionCount>0);
      const history=(await request('/api/diagnostics')).body.runs.flatMap((run:any)=>run.records);
      assert.ok(history.some((record:any)=>record.requestId===failed.requestId&&record.errorCode===failed.body.code));
    }
  });
});

test('HTTP admin story validates, saves, applies three targets and retains historical event',async()=>{
  await withApi(async request=>{
    const story=(await request(`/api/events/${STORY_ADMIN_EVENT}`)).body as NmsEvent;
    assert.equal(story.mechanism,'firewall');
    assert.equal(story.result,'blocked');
    const rule=(await request(`/api/rules/${story.ruleId}`)).body;
    assert.equal(rule.action,'deny');
    const preferences={role:'admin',screen:'events',tab:'traffic',page:2,sort:'asc',filters:{types:['connection'],results:['blocked']}};
    assert.equal((await request('/api/ui','PATCH',preferences)).status,200);
    const invalid=await request(`/api/rules/${rule.id}`,'PUT',{expectedVersion:1,requestKey:'invalid-test',rule:{...rule,source:'999.2.3.4',port:0}});
    assert.equal(invalid.status,400);
    assert.equal((await request('/api/state')).body.policy.version,1);
    const saveBody={expectedVersion:1,requestKey:'admin-save',rule:{...rule,action:'allow'}};
    const saved=await request(`/api/rules/${rule.id}`,'PUT',saveBody);
    assert.equal(saved.status,200);
    assert.equal(saved.body.policy.version,2);
    assert.ok(saved.body.devices.every((device:any)=>device.appliedVersion===1));
    assert.equal((await request(`/api/rules/${rule.id}`,'PUT',saveBody)).body.policy.version,2);
    const stale=await request(`/api/rules/${rule.id}`,'PUT',{...saveBody,requestKey:'stale-save',rule:{...rule,name:'Stale overwrite'}});
    assert.equal(stale.status,409);
    const deployed=await request('/api/deploy','POST',{requestKey:'admin-deploy',expectedVersion:2});
    assert.equal(deployed.status,200);
    assert.equal(deployed.body.operation.targetDeviceIds.length,3);
    let state:DomainState=deployed.body;
    for(let attempt=0;attempt<100&&state.operation?.status==='running';attempt++){
      await new Promise(resolve=>setTimeout(resolve,10));
      state=(await request('/api/state')).body;
    }
    assert.equal(state.operation?.status,'applied');
    assert.ok(state.devices.every(device=>device.appliedVersion===2));
    assert.deepEqual((await request(`/api/events/${STORY_ADMIN_EVENT}`)).body,story);
    const refreshed=(await request('/api/state')).body;
    assert.equal(refreshed.ui.role,'admin');
    assert.equal(refreshed.ui.screen,'events');
    assert.equal(refreshed.ui.sort,'asc');
    assert.deepEqual(refreshed.ui.filters,preferences.filters);
    assert.equal(refreshed.policy.version,2);
  });
  await withApi(async request=>{
    const restarted=(await request('/api/state')).body;
    assert.equal(restarted.policy.version,1);
    assert.equal(restarted.ui.role,'soc');
    assert.ok(restarted.devices.every((device:any)=>device.appliedVersion===1));
    assert.equal(restarted.operation,null);
  });
});

test('HTTP rejects invalid preferences and returns request IDs on missing event',async()=>{
  await withApi(async request=>{
    const invalid=await request('/api/ui','PATCH',{role:'forged-role',screen:'unknown'});
    assert.equal(invalid.status,400);
    assert.ok(invalid.requestId);
    const unknown=await request('/api/events/missing');
    assert.equal(unknown.status,404);
    assert.equal(unknown.body.requestId,unknown.requestId);
  });
});
