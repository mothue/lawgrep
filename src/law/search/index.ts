// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Keyword search over static files: an index from every pair of neighbouring characters to
// the articles that contain it. The page downloads only the few files a query needs.
//
// Articles ("docs") are numbered best first, so the start of any result list is its top.

export interface SearchMeta {
  shards: number;
  docs: number;
}

/** Makes widths and case alike without changing the length, so positions stay valid */
export function fold(s: string): string {
  return s.replace(/[^぀-ヿ一-鿿]/g, (c) => {
    const n = c.normalize("NFKC").toLowerCase();
    return n.length === 1 ? n : c;
  });
}

export const termsOf = (query: string) => [...new Set(fold(query).split(/\s+/).filter(Boolean))];

/** Distinct character pairs, each packed into 32 bits */
export function pairsOf(texts: Iterable<string>): Uint32Array {
  const found = new Set<number>();
  for (const text of texts) {
    const s = fold(text);
    for (let i = 0; i + 1 < s.length; i++) found.add(((s.charCodeAt(i) << 16) | s.charCodeAt(i + 1)) >>> 0);
  }
  return Uint32Array.from(found);
}

const shardOf = (pair: number, shards: number) => (Math.imul(pair, 0x9e3779b1) >>> 8) % shards;

/** docs[i] holds the pairs of article i. Returns the files of the index. */
export function buildShards(docs: Uint32Array[]): Uint8Array<ArrayBuffer>[] {
  const counts = new Map<number, number>();
  let total = 0;
  for (const pairs of docs) {
    total += pairs.length;
    for (const p of pairs) counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  const shards = Math.min(2048, Math.max(1, Math.ceil(total / 40_000)));

  const lists = new Map<number, { ids: Uint32Array; used: number }>();
  for (const [p, n] of counts) lists.set(p, { ids: new Uint32Array(n), used: 0 });
  docs.forEach((pairs, id) => {
    for (const p of pairs) {
      const l = lists.get(p)!;
      l.ids[l.used++] = id;
    }
  });
  const byShard: number[][] = Array.from({ length: shards }, () => []);
  for (const p of counts.keys()) byShard[shardOf(p, shards)]!.push(p);
  return byShard.map((pairs) => encodeShard(pairs.sort((a, b) => a - b).map((p) => [p, lists.get(p)!.ids])));
}

// File layout, little endian: entry count, then (pair, ids, bytes) per entry, then the ids of
// each entry as the gaps between them in LEB128
function encodeShard(entries: [pair: number, ids: Uint32Array][]): Uint8Array<ArrayBuffer> {
  const bodies = entries.map(([, ids]) => {
    const out = new Uint8Array(ids.length * 5);
    let at = 0;
    let previous = 0;
    for (const id of ids) {
      let gap = id - previous;
      previous = id;
      while (gap > 127) {
        out[at++] = (gap & 127) | 128;
        gap >>>= 7;
      }
      out[at++] = gap;
    }
    return out.subarray(0, at);
  });
  const head = new DataView(new ArrayBuffer(4 + entries.length * 12));
  head.setUint32(0, entries.length, true);
  entries.forEach(([pair, ids], i) => {
    head.setUint32(4 + i * 12, pair, true);
    head.setUint32(8 + i * 12, ids.length, true);
    head.setUint32(12 + i * 12, bodies[i]!.length, true);
  });
  const file = new Uint8Array(head.byteLength + bodies.reduce((n, b) => n + b.length, 0));
  file.set(new Uint8Array(head.buffer));
  let at = head.byteLength;
  for (const b of bodies) {
    file.set(b, at);
    at += b.length;
  }
  return file;
}

function readShard(file: Uint8Array, pair: number): Uint32Array {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const entries = view.getUint32(0, true);
  let at = 4 + entries * 12;
  for (let i = 0; i < entries; i++) {
    const bytes = view.getUint32(12 + i * 12, true);
    if (view.getUint32(4 + i * 12, true) !== pair) {
      at += bytes;
      continue;
    }
    const ids = new Uint32Array(view.getUint32(8 + i * 12, true));
    let id = 0;
    for (let k = 0; k < ids.length; k++) {
      let shift = 0;
      let byte: number;
      do {
        byte = file[at++]!;
        id += (byte & 127) << shift;
        shift += 7;
      } while (byte & 128);
      ids[k] = id;
    }
    return ids;
  }
  return new Uint32Array();
}

/**
 * Articles that contain every pair of every term, best first. A few may have the pairs but
 * not the word itself, so check the text before showing one.
 */
export async function findCandidates(
  terms: string[],
  meta: SearchMeta,
  loadShard: (shard: number) => Promise<Uint8Array>,
): Promise<Uint32Array> {
  // A single character has no pair of its own; the text check covers it
  const pairs = [...pairsOf(terms)];
  if (!pairs.length) return new Uint32Array();
  const lists = await Promise.all(pairs.map(async (p) => readShard(await loadShard(shardOf(p, meta.shards)), p)));
  lists.sort((a, b) => a.length - b.length);
  return lists.reduce(intersect);
}

export function intersect(a: Uint32Array, b: Uint32Array): Uint32Array {
  const out = new Uint32Array(Math.min(a.length, b.length));
  let n = 0;
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i]! < b[j]!) i++;
    else if (a[i]! > b[j]!) j++;
    else {
      out[n++] = a[i++]!;
      j++;
    }
  }
  return out.subarray(0, n);
}
