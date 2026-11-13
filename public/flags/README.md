# Hexa UI country flags

The six SVG images in this directory are rendered from the official
`@kaspersky/hexa-ui-icons` package, version **2.26.1**, exports
`FlagUs`, `FlagDe`, `FlagGb`, `FlagFr`, `FlagNl`, and `FlagJp` in `16x12`.

Author: AO Kaspersky Lab. License: Apache-2.0.

- Official project: https://github.com/KasperskyLab/uif
- Icon package: https://github.com/KasperskyLab/uif/tree/master/packages/kaspersky-hexa-ui-icons
- Upstream license: https://github.com/KasperskyLab/uif/blob/master/LICENSE.txt
- The complete upstream license, including its copyright notice, is retained in `LICENSE.txt`.

Reproduce the files with the locked dependencies installed:

```text
node scripts/extract-flags.mjs
```

The extraction serializes the original React SVG components without changing
their artwork. Each SVG is loaded as its own local image so the package's
repeated gradient/mask IDs cannot collide between flag instances. No external
image service or geographic lookup is used. The application labels country
assignments as demonstration data, including explicitly labeled private addresses. Addresses without country metadata have no flag.
