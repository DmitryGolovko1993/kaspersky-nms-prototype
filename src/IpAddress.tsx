import { Tooltip } from '@kaspersky/hexa-ui/tooltip';
import { Text } from '@kaspersky/hexa-ui/typography';
import { getEndpointLocation, type EndpointGeo } from '../shared/geo';
import './ip-address.css';

export interface IpAddressProps {
  address: string;
  port?: number;
  geo?: EndpointGeo;
  showCountry?: boolean;
}

const flagFiles = {
  US: 'us.svg', DE: 'de.svg', GB: 'gb.svg',
  FR: 'fr.svg', NL: 'nl.svg', JP: 'jp.svg'
} as const;

export function IpAddress({ address, port, geo, showCountry = false }: IpAddressProps) {
  const location = getEndpointLocation(address, geo);
  const countryText = `${location.name}${location.demonstration ? ' · демонстрационные данные' : ''}`;
  const flagFile = location.kind === 'country' && location.country ? flagFiles[location.country] : undefined;

  return <span className={`nms-ip-address${showCountry ? ' nms-ip-address--expanded' : ''}${flagFile ? ' nms-ip-address--flagged' : ''}`}>
    <span className="nms-ip-line">
      {flagFile && <Tooltip text={countryText} trigger={['hover', 'focus']} placement="top">
        <span
          className="nms-ip-flag"
          role="img"
          aria-label={countryText}
          tabIndex={0}
          onClick={event => event.stopPropagation()}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); }}
        ><img src={`/flags/${flagFile}`} width={16} height={12} alt="" aria-hidden="true" draggable={false} /></span>
      </Tooltip>}
      <Text type="MTR3" className="nms-ip-value">{address}{port != null ? `:${port}` : ''}</Text>
    </span>
    {showCountry && <Text type="BTR4" color="secondary" className="nms-ip-country">{countryText}</Text>}
  </span>;
}
