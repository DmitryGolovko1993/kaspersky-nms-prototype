import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApplication } from '../server/app.js';
import { STORY_ADMIN_EVENT, STORY_SOC_EVENT, type NmsEvent, type DomainState } from '../shared/types.js';

async function withApi(run: (request: (path: string, method?: string, body?: unknown) => Promise<{status:number;body:any;requestId:string|null}>) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(),'nms-api-test-'));
  const {app} = createApplication({diagnosticsDir:directory,deploymentDelayMs:5});
  const server = app.listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const address=server.address();
  assert.ok(address&&typeof address!=='string');
  const request=async(path:string,method='GET',body?:unknown)=>{
    const response=await fetch(`http://127.0.0.1:${address.port}${path}`,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,body:await response.json(),requestId:response.headers.get('X-Request-Id')};
  };
  try {await run(request);} finally {
    server.closeAllConnections();
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    rmSync(directory,{recursive:true,force:true});
  }
}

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
