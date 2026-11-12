import { useLayoutEffect, type ReactNode } from 'react';
import { ConfigProvider, ThemeKey } from '@kaspersky/hexa-ui/design-system';
import { GlobalStyle } from '@kaspersky/hexa-ui/design-system/global-style';
import { LangVariants } from '@kaspersky/hexa-ui/helpers/localization/types';
import { colorsCssVarString } from '@kaspersky/hexa-ui-core/colors/js';
import '@kaspersky/hexa-ui-core/fonts';
import '@kaspersky/hexa-ui-core/colors/css';
import '@kaspersky/hexa-ui-core/typography/css';
import './hexa-base.less';

// Compatibility aliases from the official UIF quick-start example. The charts
// package refers to palette aliases; all values still resolve to Hexa core tokens.
const palettes = ['marina', 'violet', 'marengo', 'grass', 'purple', 'yellow', 'coldgrey', 'emerald', 'orange', 'red'];
const shades = [50, 100, 200, 300, 400, 500, 600, 700];
const neutrals = [0, 50, 100, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950];
const chartAliases = `:root, .hexa-ui-light-theme {
${palettes.flatMap(name => shades.map(shade => `--${name}--${name}_${shade}: var(--color--${name}_${shade});`)).join('\n')}
${neutrals.map(shade => `--neutral--neutral_${shade}: var(--color--neutral_${shade});`).join('\n')}
--neutraloverlayinverted--neutral_aw_0: var(--color--neutral_0_inverted_transparent);
}`;

export function HexaProvider({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    document.documentElement.classList.add('hexa-ui-light-theme');
    document.documentElement.classList.remove('hexa-ui-dark-theme');
    const id = 'nms-hexa-chart-palette';
    if (!document.getElementById(id)) {
      const style = document.createElement('style');
      style.id = id;
      style.textContent = colorsCssVarString + '\n' + chartAliases;
      document.head.appendChild(style);
    }
  }, []);

  return <ConfigProvider theme={ThemeKey.Light} locale={LangVariants.RuRu}>
    <GlobalStyle />
    {children}
  </ConfigProvider>;
}
