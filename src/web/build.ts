// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Builds the site into dist/, for a static host together with its data
import { cp, rm } from "node:fs/promises";
import tailwind from "bun-plugin-tailwind";
import { versionText } from "../core/version.ts";
import { DATA, readJson, readManifest } from "../law/store.ts";
import { DOCS_PER_FILE } from "../law/search/doc.ts";
import { licensesOf } from "./licenses.ts";
import { DEFAULT_CARD, fallbackPage, withCard, writePages } from "./share.ts";

export const OUT = "dist";

async function* docFiles(count: number) {
  for (let i = 0; i < count / DOCS_PER_FILE; i++) yield readJson(`docs/${i}.gz`);
}

export async function build(withData: boolean) {
  const manifest = await readManifest(); // without data there is nothing to show
  await rm(OUT, { recursive: true, force: true });
  const page = await Bun.build({
    entrypoints: ["src/web/index.html"],
    outdir: OUT,
    minify: true,
    metafile: true,
    plugins: [tailwind],
    // Left as files: inside the style sheet, all 5 MB of them would load before the page shows
    external: ["*.woff2"],
    define: { "process.env.NODE_ENV": '"production"', "process.env.VERSION": JSON.stringify(await versionText()), "process.env.REMOTE": withData ? '"e-gov"' : '"cache"' },
  });
  // Built on its own so that it keeps the fixed name the page starts it by
  const worker = await Bun.build({ entrypoints: ["src/web/worker.ts"], outdir: OUT, minify: true, metafile: true });
  await Bun.write(`${OUT}/licenses.txt`, await licensesOf([page, worker].flatMap((b) => Object.keys(b.metafile!.inputs))));
  await cp("node_modules/oxigraph/web_bg.wasm", `${OUT}/oxigraph.wasm`);
  for (const font of ["noto-sans-jp", "noto-sans"]) {
    await cp(`node_modules/@fontsource-variable/${font}/files`, `${OUT}/files`, { recursive: true, filter: (path) => !/italic|-standard-|-wdth-/.test(path) });
  }
  const plain = await Bun.file(`${OUT}/index.html`).text();
  // Data that was converted here may have no cards
  const hasCards = withData && (await Bun.file(`${DATA}/cards/${DEFAULT_CARD}.png`).exists());
  const html = hasCards ? withCard(plain, DEFAULT_CARD) : plain;
  await Bun.write(`${OUT}/index.html`, html);
  await Bun.write(`${OUT}/404.html`, fallbackPage(html));
  if (!withData) return;
  await cp(DATA, `${OUT}/data`, { recursive: true });
  await writePages(OUT, plain, manifest, docFiles(manifest.search.docs), hasCards);
}

