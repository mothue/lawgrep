// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Converts data/xml/*.xml to data/site/, the files the web page reads, and reports how many
// references resolved.
//   laws/<ID>.nq.gz   one law in full, as N-Quads
//   cited/<ID>.gz     the places that cite one law
//   base.nq.gz        metadata of every law and all links between provisions, for SPARQL
//   search/, docs/    the keyword index and the texts of the articles it numbers
//   manifest.json     names of the laws
// scripts/cards.ts adds cards/, the pictures for link previews.
import { rename, rm } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { createGzip } from "node:zlib";
import { log, spin } from "../src/core/log.ts";
import { type Converted, hashIri } from "../src/law/convert-worker.ts";
import { readFormerNames } from "../src/law/former.ts";
import type { LawEntry } from "../src/law/refs.ts";
import { DOCS_PER_FILE } from "../src/law/search/doc.ts";
import { buildShards } from "../src/law/search/index.ts";
import { DATA } from "../src/law/store.ts";
import { BASE } from "../src/law/vocab.ts";
import { articleOf } from "../src/law/label.ts";
import { FORMAT, type Manifest } from "../src/law/manifest.ts";

/** With this few laws the page can simply load them all */
const PRELOAD_LIMIT = 10;

const files = (await Array.fromAsync(new Bun.Glob("data/xml/*.xml").scan())).sort();
const indexFile = Bun.file("data/law-index.json");
if (!files.length || !(await indexFile.exists())) {
  throw new Error("No input in data/. Run 'bun run fetch' first");
}
const lawList: LawEntry[] = await indexFile.json();
const formerNames = await readFormerNames();

await rm(DATA, { recursive: true, force: true });
let searchMeta = { shards: 0, docs: 0 };
let done = 0;
const laws = await spin("scripts::convert", () => `Converting... ${done} of ${files.length} laws`, convertAll());
const lawOf = (iri: string) => iri.slice(BASE.length).split("/")[1]!;
await writeBase();
await writeCited();
await writeSearch();
await writeManifest(); // last: the page builds only when it is there
report();

async function convertAll(): Promise<Converted[]> {
  const results = new Array<Converted>(files.length);
  let next = 0;
  const workers = Math.min(files.length, 4, Math.max(1, availableParallelism() - 1));
  await Promise.all(Array.from({ length: workers }, () => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL("../src/law/convert-worker.ts", import.meta.url));
    let at = -1;
    const step = () => {
      if (next >= files.length) {
        worker.terminate();
        return resolve();
      }
      at = next++;
      worker.postMessage({ file: files[at] });
    };
    worker.onerror = (e) => reject(new Error(e.message));
    worker.onmessage = ({ data }: MessageEvent<Converted | { file: string; error: string }>) => {
      if ("error" in data) return reject(new Error(`${data.file}: ${data.error}`));
      results[at] = data;
      done++;
      step();
    };
    worker.postMessage({ index: lawList, formerNames });
    step();
  })));
  return results;
}

async function writeBase() {
  // One gzip stream: browsers reject several joined together
  const gzip = createGzip({ level: 9 });
  const out = Bun.file(`${DATA}/base.nq.gz`).writer();
  const written = (async () => {
    for await (const chunk of gzip) out.write(chunk);
    await out.end();
  })();
  for (const l of laws) if (!gzip.write(l.base)) await new Promise((r) => gzip.once("drain", r));
  gzip.end();
  await written;
}

async function writeCited() {
  const byLaw = new Map<string, Uint8Array[]>(laws.map((l) => [l.id, []]));
  for (const l of laws) for (const [to, rows] of l.citations) byLaw.get(to)?.push(rows);
  const decoder = new TextDecoder();
  for (const [id, parts] of byLaw) {
    const rows = parts.map((p) => decoder.decode(Bun.inflateSync(new Uint8Array(p))).slice(1, -1));
    await Bun.write(`${DATA}/cited/${id}.gz`, Bun.gzipSync(`[${rows.join(",")}]`));
  }
}

async function writeSearch() {
  const citations = new Map<string, number>();
  for (const iri of laws.flatMap((l) => l.cited)) {
    const article = articleOf(iri);
    citations.set(article, (citations.get(article) ?? 0) + 1);
  }
  // Best first: what other provisions cite most, then acts before orders before rules
  const TYPES = ["Constitution", "Act", "CabinetOrder", "ImperialOrder", "MinisterialOrdinance", "Rule"];
  const docs = laws
    .flatMap((l) => l.docs.map((d) => ({ ...d, cited: citations.get(d.iri) ?? 0, type: (TYPES.indexOf(l.type) + 7) % 7 })))
    .sort((a, b) => b.cited - a.cited || a.type - b.type);
  const decoder = new TextDecoder();
  const shards = buildShards(docs.map((d) => d.pairs));
  await Promise.all(shards.map((s, i) => Bun.write(`${DATA}/search/${i}.gz`, Bun.gzipSync(s))));
  const byLaw: Record<string, number[]> = {};
  docs.forEach((d, i) => (byLaw[lawOf(d.iri)] ??= []).push(i));
  await Bun.write(`${DATA}/search/laws.gz`, Bun.gzipSync(JSON.stringify(byLaw)));
  for (let i = 0; i < docs.length; i += DOCS_PER_FILE) {
    const texts = docs.slice(i, i + DOCS_PER_FILE).map((d) => decoder.decode(Bun.inflateSync(new Uint8Array(d.text))));
    await Bun.write(`${DATA}/docs/${i / DOCS_PER_FILE}.gz`, Bun.gzipSync(`[${texts.join(",")}]`));
  }
  searchMeta = { shards: shards.length, docs: docs.length };
}

async function writeManifest() {
  const fetchedAt = Math.min(...files.map((f) => Bun.file(f).lastModified));
  const held = new Set(laws.map((l) => l.id));
  const cited = new Set(laws.flatMap((l) => l.targets.map(lawOf)).filter((id) => !held.has(id)));
  const manifest: Manifest = {
    format: FORMAT,
    fetchedAt: new Date(fetchedAt).toISOString(),
    preload: laws.length <= PRELOAD_LIMIT ? [...held] : [],
    laws: Object.fromEntries(laws.map((l) => [l.id, { short: l.abbrevs[0] ?? l.title, names: [l.title, ...l.abbrevs, l.kana].filter(Boolean), former: formerNames[l.id], num: l.num, promulgated: l.promulgated, type: l.type, size: l.size, letters: l.letters, articles: l.articles }])),
    cited: Object.fromEntries(lawList.filter((l) => cited.has(l.id)).map((l) => [l.id, l.title])),
    absent: Object.fromEntries(lawList.flatMap((l) => (l.absent && !held.has(l.id) ? [[l.id, l.absent]] : []))),
    search: searchMeta,
  };
  await Bun.write(`${DATA}/manifest.json.tmp`, JSON.stringify(manifest));
  await rename(`${DATA}/manifest.json.tmp`, `${DATA}/manifest.json`);
}

function report() {
  const tally = new Map<string, number>();
  for (const l of laws) for (const [k, n] of Object.entries(l.tally)) tally.set(k, (tally.get(k) ?? 0) + n);
  const quads = laws.reduce((n, l) => n + l.quads, 0);
  log("DONE", "scripts::convert", `${DATA}: ${laws.length} laws, ${quads} quads, ${searchMeta.docs} searchable articles`);

  const all = tally.get("references") ?? 0;
  const unresolved = [...tally].filter(([k]) => k.startsWith("unresolved")).reduce((n, [, v]) => n + v, 0);
  log("INFO", "scripts::convert", `Resolved ${all - unresolved} of ${all} references (${((100 * (all - unresolved)) / (all || 1)).toFixed(1)}%)`);
  for (const [k, v] of [...tally].filter(([k]) => k !== "references").sort((a, b) => b[1] - a[1])) {
    log("VERB", "scripts::convert", `${String(v).padStart(8)}  ${k}`);
  }
  // A link into a law we did convert must hit something; a miss is a parser bug or a stale citation
  const nodes = new Set<number>();
  for (const l of laws) for (const n of l.nodes) nodes.add(n);
  const held = new Set(laws.map((l) => l.id));
  const links = new Set(laws.flatMap((l) => l.cited).filter((t) => held.has(lawOf(t))));
  const dangling = [...links].filter((t) => !nodes.has(hashIri(t)));
  log("INFO", "scripts::convert", `${dangling.length} of ${links.size} link targets do not exist`);
  for (const t of dangling.slice(0, 10)) log("VERB", "scripts::convert", `${t}`);
}
