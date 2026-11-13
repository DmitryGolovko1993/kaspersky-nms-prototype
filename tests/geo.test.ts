import test from 'node:test';
import assert from 'node:assert/strict';
import { createFixtures } from '../shared/fixtures.js';
import { getEndpointLocation, type CountryCode, type EndpointGeo } from '../shared/geo.js';

const demo: EndpointGeo = {countryCode:'DE',source:'demo'};

test('local IPv4 ranges stay private unless explicit demo geography is supplied', () => {
  const privateAddresses = [
    '10.0.0.0', '10.255.255.255', '172.16.0.0', '172.31.255.255',
    '192.168.0.0', '192.168.255.255', '127.0.0.0', '127.255.255.255',
    '169.254.0.0', '169.254.255.255'
  ];
  for (const address of privateAddresses) {
    assert.deepEqual(getEndpointLocation(address), {
      country:null,name:'Локальная сеть',demonstration:false,kind:'private'
    }, address);
    assert.deepEqual(getEndpointLocation(address, demo), {
      country:'DE',name:'Германия',demonstration:true,kind:'country'
    }, address);
  }
  for (const address of ['9.255.255.255', '11.0.0.0', '172.15.255.255', '172.32.0.0',
    '192.167.255.255', '192.169.0.0', '126.255.255.255', '128.0.0.0', '169.253.255.255', '169.255.0.0']) {
    assert.equal(getEndpointLocation(address).kind, 'unknown', address);
    assert.equal(getEndpointLocation(address, demo).kind, 'country', address);
  }
});

test('countries require a valid IPv4 and supported explicit demo metadata', () => {
  for (const address of ['', '999.1.2.3', '1.2.3', '01.2.3.4', '192.0.2.1/24',
    '192.0.2.1:443', 'example.test', '::1', '2001:db8::1', ' 192.0.2.1']) {
    assert.equal(getEndpointLocation(address, demo).kind, 'unknown', address);
  }
  for (const metadata of [undefined, null, {}, {countryCode:'DE'}, {countryCode:'DE',source:'geoip'},
    {countryCode:'ZZ',source:'demo'}, {countryCode:'de',source:'demo'}, {countryCode:'__proto__',source:'demo'}]) {
    assert.deepEqual(getEndpointLocation('192.0.2.1', metadata as EndpointGeo | undefined), {
      country:null,name:'Не определена',demonstration:false,kind:'unknown'
    });
    assert.deepEqual(getEndpointLocation('10.20.1.10', metadata as EndpointGeo | undefined), {
      country:null,name:'Локальная сеть',demonstration:false,kind:'private'
    });
  }
  assert.equal(getEndpointLocation('8.8.8.8').country, null);
  assert.equal(getEndpointLocation('192.0.2.1').country, null);
  assert.deepEqual(getEndpointLocation('192.0.2.1', demo), {
    country:'DE',name:'Германия',demonstration:true,kind:'country'
  });
  const names: Record<CountryCode, string> = {US:'США',DE:'Германия',GB:'Великобритания',FR:'Франция',NL:'Нидерланды',JP:'Япония'};
  for (const [countryCode, name] of Object.entries(names)) {
    assert.equal(getEndpointLocation('192.0.2.1', {countryCode:countryCode as CountryCode,source:'demo'}).name, name);
  }
});

test('fixture geography is stable per address and inherited by protection events without changing counts', () => {
  const countriesByAddress = new Map<string, CountryCode>();
  for (const fullDataset of [false, true]) {
    const fixtures = createFixtures(fullDataset), repeated = createFixtures(fullDataset);
    assert.deepEqual(fixtures, repeated);
    assert.equal(fixtures.events.length, fullDataset ? 10000 : 200);
    assert.equal(fixtures.policy.rules.length, fullDataset ? 100 : 10);
    assert.equal(fixtures.devices.length, 3);
    const counts = fullDataset ? {connection:7000,ips:1200,antivirus:800,url:1000} : {connection:140,ips:24,antivirus:16,url:20};
    for (const [type, count] of Object.entries(counts)) assert.equal(fixtures.events.filter(event => event.type === type).length, count);
    const byId = new Map(fixtures.events.map(event => [event.id, event]));
    for (const event of fixtures.events) {
      assert.match(event.source, /^10\.20\.\d+\.10$/);
      assert.match(event.destination, /^192\.0\.2\.\d+$/);
      assert.equal(event.source, event.ruleSnapshot.source);
      assert.equal(event.destination, event.ruleSnapshot.destination);
      for (const [address, geo] of [[event.source, event.sourceGeo], [event.destination, event.destinationGeo]] as const) {
        assert.equal(geo?.source, 'demo');
        const location = getEndpointLocation(address, geo);
        assert.equal(location.kind, 'country');
        assert.equal(location.demonstration, true);
        assert.ok(location.country);
        const known = countriesByAddress.get(address);
        if (known) assert.equal(location.country, known);
        countriesByAddress.set(address, location.country);
      }
      if (event.type !== 'connection') {
        const parent = byId.get(event.connectionId)!;
        assert.deepEqual(event.sourceGeo, parent.sourceGeo);
        assert.notEqual(event.sourceGeo, parent.sourceGeo);
        assert.deepEqual(event.destinationGeo, parent.destinationGeo);
        assert.notEqual(event.destinationGeo, parent.destinationGeo);
      }
    }
  }
  assert.equal(countriesByAddress.size, 200);
  assert.equal(new Set(countriesByAddress.values()).size, 6);
  assert.equal(countriesByAddress.get('10.20.1.10'), 'DE');
  assert.equal(countriesByAddress.get('10.20.2.10'), 'GB');
  assert.equal(countriesByAddress.get('10.20.6.10'), 'US');
  assert.equal(countriesByAddress.get('10.20.7.10'), 'DE');
  assert.equal(countriesByAddress.get('192.0.2.1'), 'US');
  assert.equal(countriesByAddress.get('192.0.2.7'), 'US');
});
