// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Holds the store. It runs apart from the page, so a heavy query never freezes the screen
// and can be stopped by terminating the worker.
//
// Data comes in two layers: base.nq.gz has every law's metadata and all links between
// provisions, which only queries need; laws/<ID>.nq.gz has one law in full and is loaded when it is needed.
import init, { Store } from "oxigraph/web.js";
import { clauseOf, type Doc, DOCS_PER_FILE } from "../law/search/doc.ts";
import { type CitationRow, incomingOf } from "../law/cited.ts";
import { type Filter, lawsWithin } from "../law/search/filter.ts";
import { type Order, sortLaws } from "../law/search/order.ts";
import { candidatesFor, readPage, type SearchPage, type Source } from "../law/search/page.ts";
import { parseQuery, type Query } from "../law/search/query.ts";
import { compareIris, getPreview, getProvision, getToc, getWhole, lawsIn, runQuery } from "./engine.ts";
import { lawIdOf } from "../law/label.ts";
import { lawNamesOf, splitScope } from "../law/locate.ts";
import type { Manifest } from "../law/manifest.ts";
import type { Message, Request, Sample } from "./protocol.ts";

const post = (m: Message) => self.postMessage(m);
const at = (path: string) => new URL(path, self.location.href);

async function get(path: string) {
  const res = await fetch(at(path)).catch(() => {
    throw new Error(navigator.onLine ? "通信に失敗" : "オフラインのため表示不可（検索と、開いたことのない法令は通信が必要）");
  });
  if (!res.ok || !res.body) throw new Error(`${path} の読み込みに失敗 (HTTP ${res.status})`);
  return res;
}

let store: Store;
let manifest: Manifest;
const loaded = new Set<string>();

async function unzipped(path: string) {
  const res = await get(path);
  return new Response(res.body!.pipeThrough(new DecompressionStream("gzip")));
}

/** Bit by bit: the N-Quads of all links are 345 MB, and those of a tax act 200 MB */
async function addToStore(path: string) {
  let rest = "";
  const add = (quads: string) => store.load(quads, { format: "application/n-quads" });
  const reader = (await unzipped(path)).body!.pipeThrough(new TextDecoderStream()).getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    rest += r.value;
    if (rest.length < 1_000_000) continue;
    const end = rest.lastIndexOf("\n") + 1;
    add(rest.slice(0, end));
    rest = rest.slice(end);
  }
  add(rest);
}

/** Zipped size of the laws to keep at hand. Phones close a page that takes too much memory. */
const KEPT_BYTES = 1_500_000;
function makeRoom(wanted: string[]) {
  const sizeOf = (ids: Iterable<string>) => [...ids].reduce((n, id) => n + manifest.laws[id]!.size, 0);
  // Queries may be about any of what is loaded
  if (gotLinks || !loaded.size || sizeOf(loaded) + sizeOf(wanted) <= KEPT_BYTES) return;
  (store as Store & { free(): void }).free(); // its types leave this out
  store = new Store();
  loaded.clear();
}

async function loadLaws(ids: Iterable<string>) {
  const wanted = [...new Set(ids)].filter((id) => manifest.laws[id] && !loaded.has(id));
  if (!wanted.length) return;
  makeRoom(wanted);
  const name = manifest.laws[wanted[0]!]!.short;
  post({ type: "progress", text: `${name}${wanted.length > 1 ? `など${wanted.length}法令` : ""}を読み込み中…` });
  await Promise.all(wanted.map(async (id) => {
    await addToStore(`data/laws/${id}.nq.gz`);
    loaded.add(id);
  }));
}

post({ type: "progress", text: "検索エンジンを準備中…" });
const gotManifest = get("data/manifest.json").then(async (r) => void (manifest = await r.json()));

// Searching reads its own files and never needs the store
let gotEngine: Promise<void> | undefined;
const engine = () => (gotEngine ??= init({ module_or_path: at("oxigraph.wasm") }).then(() => void (store = new Store())));

// Links of every law take seconds to load, and only queries need them
let gotLinks: Promise<void> | undefined;
const links = () =>
  (gotLinks ??= (async () => {
    post({ type: "progress", text: "参照関係を読み込み中…" });
    await addToStore("data/base.nq.gz");
    await loadLaws(manifest.preload);
  })());

let citations: { id: string; rows: CitationRow[] } | undefined;
async function incoming(iri: string) {
  const id = lawIdOf(iri) ?? "";
  if (citations?.id !== id) citations = { id, rows: await (await unzipped(`data/cited/${id}.gz`)).json() };
  return incomingOf(citations.rows, iri, compareIris);
}

const shards = new Map<number, Promise<Uint8Array>>();
function loadShard(i: number) {
  let shard = shards.get(i);
  if (!shard) {
    shard = unzipped(`data/search/${i}.gz`).then(async (r) => new Uint8Array(await r.arrayBuffer()));
    shard.catch(() => shards.delete(i));
    shards.set(i, shard);
  }
  return shard;
}

let gotLawDocs: Promise<Record<string, number[]>> | undefined;
function loadLawDocs() {
  gotLawDocs ??= unzipped("data/search/laws.gz").then((r) => r.json());
  gotLawDocs.catch(() => (gotLawDocs = undefined));
  return gotLawDocs;
}

let lastSearch: { key: string; query: Query; ids: Uint32Array } | undefined;
async function search(words: string, filter: Filter | undefined, order: Order | undefined, from: number): Promise<SearchPage> {
  let last = 0;
  const source: Source = {
    meta: manifest.search,
    loadShard,
    loadLaws: loadLawDocs,
    loadDocs,
    onProgress(read, total) {
      if (performance.now() - last < 100) return;
      last = performance.now();
      post({ type: "progress", text: `${total.toLocaleString()}条のうち${read.toLocaleString()}条を確認…` });
    },
  };
  const key = JSON.stringify([words, filter, order]);
  if (lastSearch?.key !== key) {
    const scope = splitScope(words, lawNamesOf(manifest));
    const query = parseQuery(scope.words, scope.law);
    // An expression reads whole files of articles, which hold neighbours in the usual order only
    const inOrder = order && query.type === "words" ? sortLaws(Object.keys(manifest.laws), order, manifest.laws) : undefined;
    lastSearch = { key, query, ids: await candidatesFor(query, source, lawsWithin(filter, manifest.laws), inOrder) };
  }
  return readPage(lastSearch.ids, lastSearch.query, from, source);
}

const loadDocs = async (file: number): Promise<Doc[]> => (await unzipped(`data/docs/${file}.gz`)).json();
async function sample(): Promise<Sample | undefined> {
  const docs = await loadDocs(Math.floor(Math.random() * Math.ceil(manifest.search.docs / DOCS_PER_FILE)));
  const from = Math.floor(Math.random() * docs.length);
  for (const doc of [...docs.slice(from), ...docs.slice(0, from)]) {
    const text = clauseOf(doc);
    if (text) return { lawId: doc.iri.split("/")[1]!, text };
  }
}

async function answer(req: Request) {
  await gotManifest;
  if (req.type === "ready") {
    // The reader is about to choose a law
    void engine().catch(() => {});
    return manifest;
  }
  if (req.type === "sample") return sample();
  if (req.type === "search") return search(req.words, req.filter, req.order, req.from);
  if (req.type === "incoming") return incoming(req.iri);
  await engine();
  if (req.type === "preview" || req.type === "provision" || req.type === "whole") {
    const id = lawIdOf(req.iri);
    if (id) await loadLaws([id]);
    if (req.type === "whole") return getWhole(store, req.iri);
    return req.type === "preview" ? getPreview(store, req.iri) : getProvision(store, req.iri);
  }
  if (req.type === "toc") {
    await loadLaws([req.lawId]);
    return getToc(store, req.lawId);
  }
  await links();
  await loadLaws(lawsIn(req.query));
  const from = performance.now();
  const table = runQuery(store, req.query);
  return { table, ms: performance.now() - from };
}

// One at a time, in order: a query must not run while a law is half loaded
let queue: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<Request & { id: number }>) => {
  queue = queue.then(async () => {
    try {
      post({ type: "answer", id: data.id, value: await answer(data) });
    } catch (e) {
      post({ type: "error", id: data.id, message: e instanceof Error ? e.message : String(e) });
    }
  });
};
