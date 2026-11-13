import { ipv4Number } from './validation.js';

export type CountryCode = 'US' | 'DE' | 'GB' | 'FR' | 'NL' | 'JP';
export type EndpointGeo = { countryCode: CountryCode; source: 'demo' };

const countryNames: Record<CountryCode, string> = {
  US: 'США', DE: 'Германия', GB: 'Великобритания',
  FR: 'Франция', NL: 'Нидерланды', JP: 'Япония'
};

export function getEndpointLocation(address: string, geo?: EndpointGeo): {
  country: CountryCode | null;
  name: string;
  demonstration: boolean;
  kind: 'country' | 'private' | 'unknown';
} {
  const unknown = { country: null, name: 'Не определена', demonstration: false, kind: 'unknown' as const };
  const value = typeof address === 'string' ? ipv4Number(address) : null;
  if (value === null) return unknown;
  // Explicit demo labels may also illustrate flags on private addresses.
  if (geo?.source === 'demo' && typeof geo.countryCode === 'string' && Object.hasOwn(countryNames, geo.countryCode)) {
    return { country: geo.countryCode, name: countryNames[geo.countryCode], demonstration: true, kind: 'country' };
  }
  const first = value >>> 24, second = (value >>> 16) & 255;
  if (first === 10 || first === 127 || first === 172 && second >= 16 && second <= 31 ||
      first === 192 && second === 168 || first === 169 && second === 254) {
    return { country: null, name: 'Локальная сеть', demonstration: false, kind: 'private' };
  }
  // Without explicit demo metadata no country is inferred from the IP.
  return unknown;
}
