# lawgrep
A Japanese law archive but you can do SPARQL searches on it

## Usage
```sh
bun install
bun run fetch --all
bun run convert

bun run start
```

## Licence
- Code: AGPL-3.0-only (`src/web/bencho/` is MIT)
- Legal provisions: Not subject to copyright pursuant to Article 13 of the Copyright Act.
- Converted data: The parts added by lawgrep are CC0.
- Source of the legal data: [e-Gov Law Search](https://laws.e-gov.go.jp/) (Digital Agency), [Public Data License 1.0](https://www.digital.go.jp/resources/open_data/public_data_license_v1.0). Processed by lawgrep.

## Thanks
lawgrep is powered by the following data and software. Sincere thanks to all of them.

- [e-Gov Law Search](https://laws.e-gov.go.jp/) (Digital Agency): All legal data
- [Oxigraph](https://github.com/oxigraph/oxigraph): A SPARQL database that runs in the browser
- [Bun](https://bun.sh): Runtime, build, and test
- [React](https://react.dev): UI
- [Tailwind CSS](https://tailwindcss.com): Styling
- [Motion](https://motion.dev): Animations
- [Bencho](https://bencho.dev): Search bar magnifying glass icon
- [xmldom](https://github.com/xmldom/xmldom): Reading legal XML
- [Noto Sans JP / Noto Sans](https://fonts.google.com/noto), [Fontsource](https://fontsource.org): Article typography
- [TypeScript](https://www.typescriptlang.org): Implementation and type checking

Additionally, the following software was referenced for the UX:
- [osu!](https://github.com/ppy/osu): Inspiration for motion timing and easing
