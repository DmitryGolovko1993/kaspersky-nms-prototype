import { DEMO_END, DEMO_SEED, DEMO_START, type Device, type NmsEvent, type Policy, type Rule, type Severity } from './types.js';
import type { CountryCode, EndpointGeo } from './geo.js';

function randomGenerator(seed: number) { let state = seed >>> 0; return () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296); }
const id = (prefix: string, value: number) => `${prefix}-${String(value).padStart(prefix === 'rule' ? 3 : 6, '0')}`;
const demoCountries: CountryCode[] = ['US', 'DE', 'GB', 'FR', 'NL', 'JP'];
export function createFixtures(fullDataset = false): {policy: Policy; devices: Device[]; events: NmsEvent[]} {
  const count = fullDataset ? 7000 : 140, ruleCount = fullDataset ? 100 : 10;
  const random = randomGenerator(DEMO_SEED);
  const rules: Rule[] = Array.from({length: ruleCount}, (_, index) => {
    const number = index + 1, udp = number > 2 && number % 5 === 0;
    return {id:id('rule',number), position:number, name:number === 1 ? 'Доступ к демопорталу' : number === 2 ? 'Защищённый доступ к веб-сервису' : `Сегмент ${String(number).padStart(3,'0')} · ${udp ? 'DNS' : 'HTTPS'}`, source:`10.20.${number}.10`, destination:`192.0.2.${number}`, protocol:udp ? 'UDP' : 'TCP', port:udp ? 53 : 443, action:number === 1 || number % 7 === 0 ? 'deny' : 'allow'};
  });
  const devices: Device[] = [1,2,3].map(number => ({id:`ngfw-${number}`,name:`NGFW-${number}`,group:'Демонстрационная группа',appliedVersion:1,status:'success'}));
  const start = Date.parse(DEMO_START), span = Date.parse(DEMO_END) - start;
  const connections: NmsEvent[] = Array.from({length:count}, (_, index) => {
    const rule = rules[index % ruleCount];
    // Both private and TEST-NET endpoints carry explicit demo labels, not GeoIP.
    const sourceGeo: EndpointGeo = {countryCode:demoCountries[Number(rule.source.split('.')[2]) % demoCountries.length],source:'demo'};
    const destinationGeo: EndpointGeo = {countryCode:demoCountries[(Number(rule.destination.split('.')[3]) - 1) % demoCountries.length],source:'demo'};
    const timestamp = index === 0 ? '2026-11-12T08:30:00.000Z' : index === 1 ? '2026-11-12T08:20:00.000Z' : new Date(start + Math.floor(random() * (span - 2000))).toISOString();
    return {id:id('conn',index+1),timestamp,type:'connection',deviceId:devices[index % 3].id,connectionId:id('conn',index+1),source:rule.source,sourcePort:49152 + index % 16000,sourceGeo,destination:rule.destination,destinationPort:rule.port!,destinationGeo,protocol:rule.protocol as 'TCP'|'UDP',application:rule.port === 53 ? 'DNS' : 'HTTPS',result:rule.action === 'deny' ? 'blocked' : 'allowed',mechanism:rule.action === 'deny' ? 'firewall' : 'none',ruleId:rule.id,policyVersion:1,ruleSnapshot:structuredClone(rule),severity:null};
  });
  // Content inspection stories use HTTPS; DNS/UDP records stay connection-only.
  const eligible = connections.filter(event => event.ruleSnapshot.action === 'allow' && event.protocol === 'TCP');
  const protection: NmsEvent[] = [];
  let cursor = 0;
  const counts = fullDataset ? [1200,800,1000] : [24,16,20];
  for (const [typeIndex,type] of (['ips','antivirus','url'] as const).entries()) {
    for (let index = 0; index < counts[typeIndex]; index++) {
      const parent = eligible[cursor++], blocked = index === 0 || random() > 0.25;
      if (blocked) { parent.result = 'blocked'; parent.mechanism = type; }
      const severity: Severity = ['critical','high','medium','low'][index % 4] as Severity;
      const event: NmsEvent = {...structuredClone(parent),id:id(type,index+1),timestamp:new Date(Date.parse(parent.timestamp)+1000).toISOString(),type,result:blocked ? 'blocked' : type === 'url' ? 'allowed' : 'detected',mechanism:type,severity:type === 'url' ? null : severity};
      if (type === 'ips') { event.signatureId = `DEMO-IPS-${1000+index%8}`; event.detection = index === 0 ? 'Демонстрационная попытка эксплуатации веб-сервиса' : `Демонстрационная сигнатура IPS ${index % 8 + 1}`; }
      if (type === 'antivirus') {event.detection = 'Demo.TestObject'; event.fileName = `sample-${index % 6 + 1}.txt`; }
      if (type === 'url') {event.url = `https://portal-${index % 5 + 1}.example.test/page`; event.urlCategory = ['Демо-категория: развлечения','Демо-категория: облачные сервисы','Демо-категория: неизвестные сайты'][index % 3];}
      protection.push(event);
    }
  }
  return {policy:{id:'policy-main',name:'Общая политика безопасности',version:1,rules,targetDeviceIds:devices.map(device=>device.id)},devices,events:[...connections,...protection]};
}
