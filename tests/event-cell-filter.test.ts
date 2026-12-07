import test from 'node:test';
import assert from 'node:assert/strict';
import { createFixtures } from '../shared/fixtures.js';
import { applyEventCellFilter, type EventCellField } from '../shared/event-cell-filter.js';
import { filterEvents } from '../shared/analytics.js';
import { DEMO_START, DEMO_END, type EventFilters } from '../shared/types.js';

const events=createFixtures().events;
const event=events[0];
test('cell filters preserve other conditions and search, append values without duplicates',()=>{
  const filters:EventFilters={from:DEMO_START,to:DEMO_END,endpointSearch:'10.20',results:['detected'],deviceIds:['ngfw-3']};
  const before=structuredClone(filters);
  const result=applyEventCellFilter(filters,event,'deviceId').value!;
  assert.deepEqual(result.deviceIds,[...new Set(['ngfw-3',event.deviceId])]);
  assert.deepEqual({...result,deviceIds:filters.deviceIds},filters);
  assert.deepEqual(applyEventCellFilter(result,event,'deviceId').value,result);
  assert.deepEqual(filters,before);
});
test('IP cell replaces only its address condition, excludes port and country',()=>{
  const result=applyEventCellFilter({source:'192.0.2.0/24',destination:'192.0.2.1',endpointSearch:'10.'},event,'source').value!;
  assert.deepEqual(result,{source:event.source,destination:'192.0.2.1',endpointSearch:'10.'});
  assert.ok(!result.source!.includes(':'));
});
test('each displayed cell creates a condition matching the originating event',()=>{
  for(const cell of ['timestamp','deviceId','type','source','destination','application','result','severity','ruleId'] as EventCellField[]){
    const result=applyEventCellFilter({},event,cell);
    assert.deepEqual(result.errors,{});
    assert.ok(filterEvents(events,result.value).some(item=>item.id===event.id),cell);
  }
  assert.deepEqual(applyEventCellFilter({},{...event,severity:null},'severity').value,{severities:['none']});
  assert.deepEqual(applyEventCellFilter({},event,'ruleId').value,{ruleIds:[event.ruleId]});
});
test('time cell selects the displayed second with an exclusive upper bound',()=>{
  const selected={...event,timestamp:'2026-11-11T12:34:56.450Z'};
  const result=applyEventCellFilter({from:DEMO_START,to:DEMO_END,types:[event.type]},selected,'timestamp').value!;
  assert.equal(result.from,'2026-11-11T12:34:56.000Z');
  assert.equal(result.to,'2026-11-11T12:34:57.000Z');
  assert.equal(filterEvents([selected,{...selected,id:'later',timestamp:result.to!}],result).length,1);
});
