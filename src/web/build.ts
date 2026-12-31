// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Builds the site into dist/, for a static host together with its data
import { cp, rm } from "node:fs/promises";
import { basename } from "node:path";
import tailwind from "bun-plugin-tailwind";
import { versionText } from "../core/version.ts";
import { DATA, readJson, readManifest } from "../law/store.ts";
import { DOCS_PER_FILE } from "../law/search/doc.ts";
import { licensesOf } from "./licenses.ts";
import { type AppFiles, appManifest, ICON_SIZES, withApp } from "./offline.ts";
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
  const bare = await Bun.file(`${OUT}/index.html`).text();
  const plain = withData ? withApp(bare) : bare;
  // Data that was converted here may have no cards
  const hasCards = withData && (await Bun.file(`${DATA}/cards/${DEFAULT_CARD}.png`).exists());
  const html = hasCards ? withCard(plain, DEFAULT_CARD) : plain;
  await Bun.write(`${OUT}/index.html`, html);
  await Bun.write(`${OUT}/404.html`, fallbackPage(html));
  if (!withData) return;
  await cp(DATA, `${OUT}/data`, { recursive: true });
  await writeApp(html, page.outputs.map((o) => basename(o.path)));
  await writePages(OUT, plain, manifest, docFiles(manifest.search.docs), hasCards);
}

/** What a phone needs to install the site, and to open it without a connection */
async function writeApp(html: string, pageFiles: string[]) {
  const { drawIcon } = await import("./card.ts"); // drawing is not needed to start the site here
  for (const size of ICON_SIZES) await Bun.write(`${OUT}/icon-${size}.png`, drawIcon(size));
  const description = /<meta name="?description"? content="([^"]*)"/.exec(html)?.[1] ?? "";
  await Bun.write(`${OUT}/app.webmanifest`, JSON.stringify(appManifest(description)));
  const files: AppFiles = {};
  for (const path of new Set(["index.html", ...pageFiles, "worker.js", "oxigraph.wasm", "data/manifest.json", "app.webmanifest", "icon-192.png"])) {
    files[path] = `sha256-${new Bun.CryptoHasher("sha256").update(await Bun.file(`${OUT}/${path}`).bytes()).digest("base64")}`;
  }
  const list = JSON.stringify(files);
  await Bun.build({
    entrypoints: ["src/web/sw.ts"],
    outdir: OUT,
    minify: true,
    define: { APP_FILES: list, APP_VERSION: JSON.stringify(Bun.hash(list).toString(36)), "process.env.REMOTE": '"e-gov"' },
  });
}

