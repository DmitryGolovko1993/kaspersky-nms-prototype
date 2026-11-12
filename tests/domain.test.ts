import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { createDomain, DomainError } from '../server/domain.js';
import { createFixtures } from '../shared/fixtures.js';
import { addressMatches } from '../shared/validation.js';
import { aggregateDashboard, eventsToCsv, filterEvents } from '../shared/analytics.js';
import { DEMO_END, DEMO_START, STORY_ADMIN_EVENT, STORY_SOC_EVENT, type DomainAction, type NmsEvent } from '../shared/types.js';

test('fixtures are deterministic and both prepared stories are consistent with ordered historical rules',()=>{
  const fixtures=createFixtures(true);
  assert.deepEqual(fixtures,createFixtures(true));
  assert.equal(fixtures.events.length,10000);
  assert.equal(fixtures.policy.rules.length,100);
  assert.equal(fixtures.devices.length,3);
  assert.equal(new Set(fixtures.events.map(event=>event.id)).size,10000);
  for(const [type,count] of Object.entries({connection:7000,ips:1200,antivirus:800,url:1000})) assert.equal(fixtures.events.filter(event=>event.type===type).length,count);
  const byId=new Map(fixtures.events.map(event=>[event.id,event]));
  for(const event of fixtures.events) {
    assert.ok(event.timestamp>=DEMO_START&&event.timestamp<DEMO_END);
    const firstMatch=fixtures.policy.rules.find(rule=>addressMatches(event.source,rule.source)&&addressMatches(event.destination,rule.destination)&&(rule.protocol==='any'||rule.protocol===event.protocol&&rule.port===event.destinationPort));
    assert.equal(firstMatch?.id,event.ruleId);
    assert.deepEqual(event.ruleSnapshot,firstMatch);
    if(event.type!=='connection') {
      const connection=byId.get(event.connectionId)!;
      assert.equal(connection.type,'connection');
      for(const field of ['deviceId','source','sourcePort','destination','destinationPort','protocol','ruleId','policyVersion'] as const) assert.equal(connection[field],event[field]);
      assert.equal(connection.ruleSnapshot.action,'allow');
      assert.ok(connection.timestamp<=event.timestamp);
      assert.equal(connection.result,event.result==='blocked'?'blocked':'allowed');
      if(event.result==='blocked')assert.equal(connection.mechanism,event.type);
    }
  }
  const admin=byId.get(STORY_ADMIN_EVENT)!,soc=byId.get(STORY_SOC_EVENT)!;
  assert.equal(admin.mechanism,'firewall');assert.equal(admin.destinationPort,443);assert.equal(admin.ruleSnapshot.action,'deny');
  assert.equal(soc.mechanism,'ips');assert.equal(soc.ruleSnapshot.action,'allow');assert.equal(soc.result,'blocked');
  assert.ok(admin.timestamp>='2026-11-11T09:00:00.000Z'&&soc.timestamp>='2026-11-11T09:00:00.000Z');
});

test('all dashboard drilldowns match shared filter and CSV, including missing severity and intersected periods',()=>{
  const {events}=createFixtures(true);
  for(const kind of ['security','traffic'] as const) {
    for(const filters of [{},{from:'2026-11-11T20:00:00.000Z',to:'2026-11-12T08:45:00.000Z',deviceIds:['ngfw-1','ngfw-2']}]) {
      const dashboard=aggregateDashboard(events,kind,filters);
      assert.equal(dashboard.widgets.length,4);
      for(const widget of dashboard.widgets)for(const item of widget.items) {
        const selected=filterEvents(events,item.filters);
        assert.equal(selected.length,item.value);
        assert.equal(eventsToCsv(selected).trimEnd().split('\r\n').length-1,item.value);
        if(widget.id==='severity'&&item.key==='none')assert.ok(selected.every(event=>event.type==='url'&&event.severity===null));
      }
    }
  }
  const ipsConnection=events.find(event=>event.id==='conn-000002')!;
  assert.equal(ipsConnection.result,'blocked');
  const traffic=aggregateDashboard(events,'traffic');
  assert.equal(traffic.blockedCount,filterEvents(events,{types:['connection'],results:['blocked']}).length);
});

test('filter AND/OR, subnet, absent values, pagination and CSV ordering are consistent',()=>{
  const domain=createDomain();
  const filter={types:['ips','antivirus'] as NmsEvent['type'][],deviceIds:['ngfw-1','ngfw-2'],source:'10.20.0.0/16'};
  const page=domain.queryEvents(filter);
  assert.ok(page.items.every(event=>event.type!=='url'&&event.type!=='connection'&&event.deviceId!=='ngfw-3'));
  assert.equal(domain.queryEvents({types:['connection'],detection:'Demo'}).total,0);
  assert.equal(domain.queryEvents({source:'203.0.113.255'}).total,0);
  const all=domain.queryEvents({});assert.equal(all.total,200);assert.equal(all.items.length,50);
  const second=domain.queryEvents({},2);assert.ok(second.items.every(event=>!all.items.some(other=>event.id===other.id)));
  const csv=domain.exportCsv({});assert.equal(csv.trimEnd().split('\r\n').length,201);assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.split('\r\n')[1].startsWith(`"${all.items[0].id}"`));
  const malicious={...all.items[0],detection:'=HYPERLINK("secret")\nnext'};
  assert.ok(eventsToCsv([malicious]).includes('"\'=HYPERLINK(""secret"")\nnext"'));
  assert.throws(()=>domain.queryEvents({source:'999.1.2.3'}),error=>error instanceof DomainError&&error.status===400);
});

test('SOC cannot mutate; admin saves atomically with expected-version and idempotency protection',()=>{
  const domain=createDomain();
  const original=domain.getRule('rule-001'),changed={...original,action:'allow' as const};
  assert.throws(()=>domain.saveRule(original.id,changed,1,'save-1'),error=>error instanceof DomainError&&error.status===403);
  assert.throws(()=>domain.startDeployment('apply-1'),error=>error instanceof DomainError&&error.status===403);
  domain.updatePreferences({role:'admin'});
  for(const invalid of [{...changed,name:' '},{...changed,source:'10.0.0.999'},{...changed,destination:'10.0.0.0/33'},{...changed,port:0},{...changed,port:443.5},{...changed,action:'invalid'}]) {
    assert.throws(()=>domain.saveRule(original.id,invalid,1,'bad'),DomainError);
    assert.deepEqual(domain.getRule(original.id),original);assert.equal(domain.state.policy.version,1);
  }
  assert.deepEqual(domain.saveRule(original.id,original,1,'noop'),{changed:false,version:1});
  const event=domain.getEvent(STORY_ADMIN_EVENT),before=domain.exportCsv({});
  const result=domain.saveRule(original.id,changed,1,'save-1');
  assert.equal(result.version,2);assert.equal(result.changed,true);
  assert.equal(domain.state.devices.every(device=>device.appliedVersion===1),true);
  assert.deepEqual(domain.saveRule(original.id,changed,1,'save-1'),result);
  assert.equal(domain.state.policy.version,2);
  assert.throws(()=>domain.saveRule(original.id,{...changed,name:'new'},1,'save-2'),error=>error instanceof DomainError&&error.code==='STALE_VERSION');
  assert.throws(()=>domain.saveRule(original.id,{...changed,name:'new'},2,'save-1'),error=>error instanceof DomainError&&error.code==='REQUEST_CONFLICT');
  assert.deepEqual(domain.getEvent(event.id),event);assert.equal(domain.exportCsv({}),before);
});

test('successful apply locks snapshot, survives role switch, and keeps historical data unchanged',async()=>{
  const domain=createDomain({deploymentDelayMs:20});
  try {
    domain.updatePreferences({role:'admin',screen:'rules'});
    const rule=domain.getRule('rule-001'),history=domain.exportCsv({});
    domain.saveRule(rule.id,{...rule,action:'allow'},1,'save');
    const operation=domain.startDeployment('apply');
    assert.equal(operation.targetDeviceIds.length,3);assert.equal(operation.version,2);
    assert.equal(domain.startDeployment('apply').id,operation.id);
    assert.throws(()=>domain.startDeployment('other'),error=>error instanceof DomainError&&error.code==='DEPLOYMENT_RUNNING');
    assert.throws(()=>domain.saveRule(rule.id,{...rule,name:'new'},2,'save2'),error=>error instanceof DomainError&&error.code==='DEPLOYMENT_RUNNING');
    domain.updatePreferences({role:'soc'});
    await wait(50);
    assert.equal(domain.state.operation?.status,'applied');
    assert.ok(domain.state.devices.every(device=>device.appliedVersion===2));
    assert.equal(domain.exportCsv({}),history);
    assert.equal(domain.getState().ui.screen,'rules');
    const fresh=createDomain();assert.equal(fresh.state.policy.version,1);assert.equal(fresh.state.ui.role,'soc');assert.equal(fresh.state.operation,null);
  } finally {domain.dispose();}
});

test('partial apply retries only failed targets and rejects retry after newer save',async()=>{
  const actions:string[]=[];
  const domain=createDomain({deploymentDelayMs:20,onAction:action=>{if(action.action==='deployment.target')actions.push(action.deviceId!);}});
  try {
    domain.updatePreferences({role:'admin'});
    const rule=domain.getRule('rule-001');domain.saveRule(rule.id,{...rule,action:'allow'},1,'save');
    domain.setScenario('ngfw3-offline');const operation=domain.startDeployment('apply');
    await wait(50);
    assert.equal(domain.state.scenario,'none');assert.equal(domain.state.operation?.status,'partial');
    assert.deepEqual(domain.state.devices.map(device=>device.appliedVersion),[2,2,1]);
    domain.retryDeployment(operation.id,'retry');await wait(50);
    assert.equal(domain.state.operation?.status,'applied');assert.equal(domain.state.policy.version,2);
    assert.deepEqual(actions,['ngfw-1','ngfw-2','ngfw-3','ngfw-3']);
    domain.setScenario('deployment-fail');const failed=domain.startDeployment('apply-again');await wait(50);
    assert.equal(domain.state.operation?.status,'failed');
    domain.saveRule(rule.id,{...rule,name:'Новая сохранённая версия'},2,'save-new');
    assert.throws(()=>domain.retryDeployment(failed.id,'stale'),error=>error instanceof DomainError&&error.code==='STALE_OPERATION');
    assert.equal(domain.state.policy.version,3);
  } finally {domain.dispose();}
});

test('load failure scenarios are one-shot and do not grant SOC edit rights',()=>{
  const domain=createDomain();
  domain.setScenario('events-timeout');assert.equal(domain.consumeLoadFailure('dashboard'),null);
  assert.equal(domain.consumeLoadFailure('events'),'timeout');assert.equal(domain.consumeLoadFailure('events'),null);
  assert.throws(()=>domain.startDeployment('apply'),error=>error instanceof DomainError&&error.status===403);
  domain.updatePreferences({page:3});domain.updatePreferences({filters:{types:['ips']}});assert.equal(domain.state.ui.page,1);
  assert.throws(()=>domain.updatePreferences({role:'owner'}),DomainError);
});

test('global analytics context persists separately from drilldown and survives interface reload',()=>{
  const domain=createDomain({fullDataset:true});
  const analyticsFilters={from:'2026-11-11T09:00:00.000Z',to:DEMO_END,deviceIds:['ngfw-1','ngfw-2']};
  domain.updatePreferences({analyticsFilters,filters:analyticsFilters});
  const before=domain.dashboard('security');
  const drill=before.widgets.find(widget=>widget.id==='timeline')!.items[0].filters;
  domain.updatePreferences({screen:'events',filters:{...drill,results:['blocked']}});
  assert.deepEqual(domain.state.ui.analyticsFilters,analyticsFilters);
  assert.notDeepEqual(domain.state.ui.filters,domain.state.ui.analyticsFilters);
  assert.deepEqual(domain.dashboard('security'),before);
  // F5 reads the same process state; no browser storage is used as an authority.
  const reloaded=domain.getState();assert.deepEqual(reloaded.ui.analyticsFilters,analyticsFilters);assert.deepEqual(reloaded.ui.filters,domain.state.ui.filters);
  domain.updatePreferences({screen:'dashboards'});assert.deepEqual(domain.dashboard('security'),before);
  const stateBefore=domain.getState();
  assert.throws(()=>domain.updatePreferences({analyticsFilters:{...analyticsFilters,types:['ips']}}),error=>error instanceof DomainError&&error.status===400);
  assert.deepEqual(domain.getState(),stateBefore);
  assert.throws(()=>domain.updatePreferences({analyticsFilters:{deviceIds:['not-a-device']}}),DomainError);
  const fresh=createDomain();assert.deepEqual(fresh.state.ui.analyticsFilters,{from:DEMO_START,to:DEMO_END});
});

test('API enum boundaries reject arrays and objects without corrupting saved state',()=>{
  const domain=createDomain();domain.updatePreferences({role:'admin'});
  const before=domain.getState(),rule=domain.getRule('rule-001');
  for(const protocol of [['TCP'],{value:'TCP'},null,1])assert.throws(()=>domain.saveRule(rule.id,{...rule,protocol},1,'bad-protocol'),DomainError);
  for(const action of [['allow'],{value:'allow'},null,true])assert.throws(()=>domain.saveRule(rule.id,{...rule,action},1,'bad-action'),DomainError);
  for(const screen of [['rules'],{value:'rules'},null])assert.throws(()=>domain.updatePreferences({screen}),DomainError);
  for(const scenario of [['events-error'],{value:'events-error'},null])assert.throws(()=>domain.setScenario(scenario),DomainError);
  assert.deepEqual(domain.getState(),before);
});

test('scenario diagnostics retain controlled selection and actual deployment outcome context',async()=>{
  const actions:DomainAction[]=[];
  const domain=createDomain({deploymentDelayMs:10,onAction:action=>actions.push(action)});
  try {
    domain.updatePreferences({role:'admin'});domain.setScenario('ngfw3-offline');domain.startDeployment('metadata');await wait(30);
    assert.equal(actions.find(action=>action.action==='scenario.select')!.scenarioCode,'ngfw3-offline');
    assert.equal(actions.find(action=>action.action==='deployment.finish')!.scenarioCode,'ngfw3-offline');
    assert.equal(actions.filter(action=>action.action==='deployment.target').every(action=>action.scenarioCode==='ngfw3-offline'),true);
  }finally{domain.dispose();}
});
