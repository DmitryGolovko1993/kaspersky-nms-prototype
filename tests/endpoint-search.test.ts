import test from 'node:test';
import assert from 'node:assert/strict';
import { filterEvents } from '../shared/analytics.js';
import { createFixtures } from '../shared/fixtures.js';
import { validateFilters } from '../shared/validation.js';
import type { NmsEvent } from '../shared/types.js';

test('endpoint search matches either IP with literal substrings and no duplicate rows', () => {
  const template = createFixtures().events[0];
  const events: NmsEvent[] = [
    {...template,id:'source-match',source:'203.0.113.11',destination:'192.0.2.10'},
    {...template,id:'destination-match',source:'10.20.1.10',destination:'203.0.113.12'},
    {...template,id:'both-match',source:'203.0.113.13',destination:'203.0.113.14'},
    {...template,id:'no-match',source:'10.20.1.10',destination:'192.0.2.10'}
  ];
  const ids = (query:string) => filterEvents(events, {endpointSearch:query}).map(event => event.id).sort();
  assert.deepEqual(ids('203.0.113.'), ['both-match','destination-match','source-match']);
  assert.deepEqual(ids('.113.11'), ['source-match']);
  assert.deepEqual(ids('203.0.113.12'), ['destination-match']);
  for (const query of ['198.51.100', '203.*', '^203', '.*', ':443', '49152', 'США', 'US', 'HTTPS', 'source-match']) {
    assert.deepEqual(ids(query), [], query);
  }
  assert.equal(ids('').length, events.length);
});

test('endpoint search is AND with exact addresses, CIDR, enum conditions and existing drilldown context', () => {
  const {events} = createFixtures();
  const filters = {endpointSearch:'192.0.2.2',source:'10.20.2.0/24',destination:'192.0.2.2',
    types:['ips','connection'] as NmsEvent['type'][],deviceIds:['ngfw-2'],ruleIds:['rule-002']};
  const result = filterEvents(events, filters);
  assert.ok(result.length);
  assert.ok(result.every(event => event.destination === '192.0.2.2' && event.source.startsWith('10.20.2.') &&
    ['ips','connection'].includes(event.type) && event.deviceId === 'ngfw-2' && event.ruleId === 'rule-002'));
  assert.equal(filterEvents(events, {...filters,source:'10.20.1.0/24'}).length, 0);
  assert.equal(filterEvents(events, {...filters,destination:'192.0.2.1'}).length, 0);
  assert.equal(filterEvents(events, {source:'10.20.2'}).length, 0);
  assert.ok(filterEvents(events, {endpointSearch:'10.20.2'}).length);
});

test('endpoint search validation trims strings, omits empty input and rejects invalid types and excess length', () => {
  assert.deepEqual(validateFilters({endpointSearch:'  10.20.  ',source:'10.20.0.0/16'}), {
    value:{endpointSearch:'10.20.',source:'10.20.0.0/16'},errors:{}
  });
  for (const value of ['', '   ', '\t\n', undefined]) {
    assert.deepEqual(validateFilters({endpointSearch:value,types:['ips']}), {value:{types:['ips']},errors:{}});
  }
  assert.equal(validateFilters({endpointSearch:' '.repeat(20)+'x'.repeat(100)+' '.repeat(20)}).value?.endpointSearch?.length, 100);
  for (const value of [null, 123, true, false, [], ['10.20'], {}, {query:'10.20'}, 'x'.repeat(101)]) {
    const result = validateFilters({endpointSearch:value});
    assert.equal(result.value, undefined, JSON.stringify(value));
    assert.ok(result.errors.endpointSearch);
  }
  const literal = validateFilters({endpointSearch:'^10\\.20.*'});
  assert.equal(literal.value?.endpointSearch, '^10\\.20.*');
  assert.equal(filterEvents(createFixtures().events, literal.value!).length, 0);
});
