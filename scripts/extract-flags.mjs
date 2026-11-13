// Reproduce the six local SVG assets from the locked official Hexa icon package.
// No download, new dependency, or runtime ReactDOMServer import is required.
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const icons = require('@kaspersky/hexa-ui-icons/16x12');
const pkg = JSON.parse(await readFile(new URL('../node_modules/@kaspersky/hexa-ui-icons/package.json', import.meta.url), 'utf8'));
if (pkg.version !== '2.26.1' || pkg.license !== 'Apache-2.0') {
  throw new Error('Review the icon version and attribution before replacing the 2.26.1 assets.');
}

const output = new URL('../public/flags/', import.meta.url);
await mkdir(output, { recursive: true });
for (const suffix of ['Us', 'De', 'Gb', 'Fr', 'Nl', 'Jp']) {
  const svg = renderToStaticMarkup(React.createElement(icons[`Flag${suffix}`]));
  if (!svg.startsWith('<svg') || !svg.includes('viewBox="0 0 16 12"')) throw new Error(`Unexpected Flag${suffix} output`);
  await writeFile(new URL(`${suffix.toLowerCase()}.svg`, output), `${svg}\n`, 'utf8');
}
console.log('Extracted six official Hexa 16×12 flags to public/flags.');
