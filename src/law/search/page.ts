// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { type Doc, DOCS_PER_FILE, findByRegex, findInDoc, type Hit } from "./doc.ts";
import { findCandidates, intersect, type SearchMeta } from "./index.ts";
import { sortArticles } from "./order.ts";
import type { Query } from "./query.ts";

export interface SearchPage {
  hits: Hit[];
  /** Articles the index offers. Some of them may turn out not to match. */
  candidates: number;
  /** Where the next page starts, if there is more */
  next?: number;
}
export interface Source {
  meta: SearchMeta;
  loadShard(shard: number): Promise<Uint8Array>;
  loadDocs(file: number): Promise<Doc[]>;
  /** Numbers of the articles of each law, by law ID */
  loadLaws(): Promise<Record<string, number[]>>;
  /** Called now and then while many articles are read */
  onProgress?(read: number, total: number): void;
}

const HITS_PER_PAGE = 20;
/** Words nearly always match what the index offers, so few articles are read to fill a page */
const WORDS_AT_ONCE = HITS_PER_PAGE;
const REGEX_AT_ONCE = 8 * DOCS_PER_FILE;
/** With words, stop after this many articles even with few hits: the reader can ask to go on */
const WORDS_LIMIT = 10 * HITS_PER_PAGE;
/** Without any hit, look further before giving up: a long phrase of common words has many false candidates */
const EMPTY_LIMIT = 10 * WORDS_LIMIT;

/** Numbers of the articles worth reading, best first. Only those of `laws`, if given, and by law in the order of `inOrder`. */
export async function candidatesFor(query: Query, source: Source, laws?: Set<string>, inOrder?: string[]): Promise<Uint32Array> {
  if (!laws && !inOrder) return candidatesIn(query, source);
  const [all, byLaw] = await Promise.all([candidatesIn(query, source), source.loadLaws()]);
  const sorted = inOrder ? sortArticles(all, inOrder, byLaw, source.meta.docs) : all;
  if (!laws) return sorted;
  const isWanted = new Uint8Array(source.meta.docs);
  for (const law of laws) for (const id of byLaw[law] ?? []) isWanted[id] = 1;
  return sorted.filter((id) => isWanted[id]);
}

async function candidatesIn(query: Query, { meta, loadShard, loadLaws }: Source): Promise<Uint32Array> {
  const known = (query.type === "words" ? query.terms : query.literals).filter((t) => t.length > 1);
  const found = known.length ? findCandidates(known, meta, loadShard) : undefined;
  if (query.law) {
    const inLaw = Uint32Array.from((await loadLaws())[query.law] ?? []);
    return found ? intersect(inLaw, await found) : inLaw;
  }
  return found ?? Uint32Array.from({ length: meta.docs }, (_, i) => i);
}

/** Reads the articles in `ids`, from the best one on, until a page is full */
export async function readPage(ids: Uint32Array, query: Query, from: number, { loadDocs, onProgress }: Source): Promise<SearchPage> {
  const hits: Hit[] = [];
  const [atOnce, limit] = query.type === "words" && !query.law ? [WORDS_AT_ONCE, () => (hits.length ? WORDS_LIMIT : EMPTY_LIMIT)] as const : [REGEX_AT_ONCE, () => Infinity] as const;
  const find = (doc: Doc) => (query.type === "words" ? findInDoc(doc, query.terms) : findByRegex(doc, query.regex));
  let files = new Map<number, Promise<Doc[]>>();
  let next = from;
  while (next < ids.length && hits.length < HITS_PER_PAGE && next < from + limit()) {
    const some = ids.subarray(next, next + atOnce);
    const wanted = new Map<number, Promise<Doc[]>>();
    for (const id of some) {
      const file = Math.floor(id / DOCS_PER_FILE);
      if (!wanted.has(file)) wanted.set(file, files.get(file) ?? loadDocs(file));
    }
    files = wanted; // drops the files before these: all texts together would take a gigabyte
    for (const id of some) {
      const hit = find((await files.get(Math.floor(id / DOCS_PER_FILE))!)[id % DOCS_PER_FILE]!);
      next++;
      if (hit && hits.push(hit) === HITS_PER_PAGE) break;
    }
    onProgress?.(next, ids.length);
  }
  return { hits, candidates: ids.length, next: next < ids.length ? next : undefined };
}
