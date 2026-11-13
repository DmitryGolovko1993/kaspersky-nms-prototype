import test from 'node:test';
import assert from 'node:assert/strict';
import { activeFilterFields, applyFilterField, removeFilterField, resetEventFilters, type FilterField } from '../shared/filter-controls.js';
import { filterEvents } from '../shared/analytics.js';
import { createFixtures } from '../shared/fixtures.js';
import { DEMO_START, DEMO_END, type EventFilters } from '../shared/types.js';

const base: EventFilters = {from:DEMO_START,to:DEMO_END,deviceIds:['ngfw-1','ngfw-2']};
const drill: EventFilters = {from:'2026-11-11T09:00:00.000Z',to:DEMO_END,deviceIds:['ngfw-1'],ruleIds:['rule-002'],types:['ips','antivirus']};

test('active conditions hide equivalent global context but retain partial local period/device overrides', () => {
  assert.deepEqual(activeFilterFields({...base,deviceIds:['ngfw-2','ngfw-1','ngfw-2']}, base), []);
  assert.deepEqual(activeFilterFields({from:'2026-11-05T12:00:00+03:00',to:DEMO_END,deviceIds:['ngfw-2','ngfw-1']}, base), []);
  assert.deepEqual(activeFilterFields({types:[],detection:'',deviceIds:[]}, {}), []);
  assert.deepEqual(activeFilterFields({}, base), ['period','deviceIds']);
  assert.deepEqual(activeFilterFields({...base,from:undefined}, base), ['period']);
  assert.deepEqual(activeFilterFields({...base,to:undefined}, base), ['period']);
  assert.deepEqual(activeFilterFields({...base,deviceIds:['ngfw-3']}, base), ['deviceIds']);
  assert.deepEqual(activeFilterFields({...base,types:['url'],severities:['none'],source:'10.20.0.0/16',detection:'Demo'}, base), ['types','severities','source','detection']);
});

test('single-field apply preserves drilldown period, devices and unrelated conditions without array mutation', () => {
  const input = structuredClone(drill), values = [' blocked ', 'blocked', 'detected'];
  const result = applyFilterField(input, 'results', values);
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.value, {...drill,results:['blocked','detected']});
  assert.deepEqual(input, drill);
  assert.deepEqual(values, [' blocked ', 'blocked', 'detected']);
  assert.notEqual(result.value!.types, input.types);
  assert.notEqual(result.value!.deviceIds, input.deviceIds);
  assert.notEqual(result.value!.ruleIds, input.ruleIds);
  result.value!.ruleIds!.push('rule-003');
  assert.deepEqual(input.ruleIds, ['rule-002']);
  assert.deepEqual(applyFilterField(drill, 'source', ' 10.20.0.0/16 ').value, {...drill,source:'10.20.0.0/16'});
  assert.deepEqual(applyFilterField(drill, 'period', {from:DEMO_START,to:DEMO_END}).value, {...drill,from:DEMO_START,to:DEMO_END});
  assert.deepEqual(applyFilterField(drill, 'deviceIds', ['ngfw-2']).value, {...drill,deviceIds:['ngfw-2']});
  assert.deepEqual(applyFilterField({...drill,endpointSearch:'10.20.'}, 'results', ['blocked']).value,
    {...drill,endpointSearch:'10.20.',results:['blocked']});
});

test('removing one condition and resetting restore global context without losing unrelated filters or aliasing arrays', () => {
  const current: EventFilters = {...drill,source:'10.20.2.10',results:['blocked']};
  const removed = removeFilterField(current, 'source', base);
  assert.deepEqual(removed, {...drill,results:['blocked']});
  assert.equal(current.source, '10.20.2.10');
  assert.deepEqual(removeFilterField(current, 'period', base), {...current,from:base.from,to:base.to});
  const restoredDevices = removeFilterField(current, 'deviceIds', base);
  assert.deepEqual(restoredDevices, {...current,deviceIds:base.deviceIds});
  restoredDevices.deviceIds!.push('ngfw-3');
  assert.deepEqual(base.deviceIds, ['ngfw-1','ngfw-2']);
  assert.deepEqual(current.deviceIds, ['ngfw-1']);
  assert.deepEqual(removeFilterField({from:DEMO_START,to:DEMO_END,source:'10.20.1.10'}, 'period', {}), {source:'10.20.1.10'});
  assert.deepEqual(removeFilterField({deviceIds:['ngfw-1'],source:'10.20.1.10'}, 'deviceIds', {}), {source:'10.20.1.10'});
  const reset = resetEventFilters({...base,source:'10.20.1.10',ruleIds:['rule-001'],types:['url']});
  assert.deepEqual(reset, base);
  assert.notEqual(reset.deviceIds, base.deviceIds);
  assert.deepEqual(resetEventFilters({}), {});
  assert.deepEqual(resetEventFilters({...base,endpointSearch:'10.20.'}), base);
  assert.deepEqual(removeFilterField({...current,endpointSearch:'10.20.'}, 'source', base), {...removed,endpointSearch:'10.20.'});
});

test('empty, unsupported and invalid edits fail explicitly; full merged filter validation is retained', () => {
  const invalid: [FilterField, string | string[] | {from?:string;to?:string}][] = [
    ['source',''], ['source','  '], ['source','999.1.2.3'], ['destination','10.20.0.0/33'],
    ['detection',''], ['detection','a'.repeat(101)], ['types',[]], ['types',['unsupported']],
    ['results',['deny']], ['severities',['unknown']], ['deviceIds',['ngfw-4']],
    ['applications',['']], ['urlCategories',['  ']], ['ruleIds',[]], ['types','ips'],
    ['period',{}], ['period',{from:DEMO_START}], ['period',{to:DEMO_END}],
    ['period',{from:DEMO_END,to:DEMO_START}], ['period',{from:DEMO_END,to:DEMO_END}],
    ['period',{from:'invalid',to:DEMO_END}]
  ];
  for (const [field,value] of invalid) {
    const result = applyFilterField(drill, field, value);
    assert.equal(result.value, undefined, `${field}: ${JSON.stringify(value)}`);
    assert.ok(Object.keys(result.errors).length);
  }
  assert.equal(applyFilterField(drill, 'exclude' as FilterField, 'ips').value, undefined);
  assert.ok(applyFilterField({from:DEMO_END,to:DEMO_START}, 'source', '10.20.1.10').errors.to);
  assert.ok(applyFilterField(drill, 'applications', Array.from({length:101}, (_,i) => `app-${i}`)).errors.applications);
});

test('supported condition edits preserve AND/OR, CIDR, missing severity and detection substring semantics', () => {
  const {events} = createFixtures();
  let filters: EventFilters = {};
  filters = applyFilterField(filters, 'types', ['ips','antivirus']).value!;
  filters = applyFilterField(filters, 'source', '10.20.0.0/16').value!;
  filters = applyFilterField(filters, 'results', ['blocked','detected']).value!;
  const selected = filterEvents(events, filters);
  assert.ok(selected.length);
  assert.ok(selected.every(event => ['ips','antivirus'].includes(event.type) && event.source.startsWith('10.20.') && ['blocked','detected'].includes(event.result)));
  assert.deepEqual(new Set(selected.map(event => event.type)), new Set(['ips','antivirus']));
  const missingSeverity = applyFilterField({types:['url']}, 'severities', ['none']).value!;
  assert.ok(filterEvents(events, missingSeverity).length);
  assert.ok(filterEvents(events, missingSeverity).every(event => event.type === 'url' && event.severity === null));
  const detection = applyFilterField({types:['antivirus']}, 'detection', 'demo.TEST').value!;
  assert.ok(filterEvents(events, detection).length);
  assert.ok(filterEvents(events, detection).every(event => event.detection === 'Demo.TestObject'));
  assert.equal(filterEvents(events, applyFilterField({}, 'applications', ['https']).value!).length, 0);
  assert.ok(filterEvents(events, applyFilterField({}, 'applications', ['HTTPS','DNS']).value!).length);
});
