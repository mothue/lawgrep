// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The places that cite a law, one small file per cited law. The links of all laws together take
// 345 MB in memory, more than a phone gives to a page.
import { lawIdOf } from "./label.ts";
import type { Quad } from "./quads.ts";
import { type Snippet, snippet } from "./search/doc.ts";
import { BASE, NS } from "./vocab.ts";

/** `to` is the rest of the IRI after the law, empty for the law as a whole. `from` is an IRI without its base. */
export type CitationRow = [to: string, from: string, start: number, before: string, match: string, after: string];

/** What one law cites, by the ID of the cited law */
export function citationsOf(quads: Quad[]): Map<string, CitationRow[]> {
  const texts = new Map<string, string>();
  const refs = new Map<string, { source?: string; match?: string; start?: number; targets: string[]; isDated?: boolean }>();
  for (const { subject, predicate, object } of quads) {
    const p = predicate.value.slice(NS.length);
    if (p === "text") texts.set(subject.value, object.value);
    else if (subject.value.includes("/ref/")) {
      let ref = refs.get(subject.value);
      if (!ref) refs.set(subject.value, (ref = { targets: [] }));
      if (p === "source") ref.source = object.value;
      else if (p === "sourceText") ref.match = object.value;
      else if (p === "start") ref.start = Number(object.value);
      else if (p === "target") ref.targets.push(object.value);
      else if (p === "dated") ref.isDated = true;
    }
  }
  const out = new Map<string, CitationRow[]>();
  for (const { source, match, start, targets, isDated } of refs.values()) {
    if (isDated || !targets.length) continue;
    const s = snippet(source!, texts.get(source!)!, start!, match!);
    for (const target of targets) {
      const id = lawIdOf(target)!;
      const rows = out.get(id) ?? [];
      out.set(id, rows);
      rows.push([target.slice(`${BASE}law/${id}`.length), source!.slice(BASE.length), start!, s.before, s.match, s.after]);
    }
  }
  return out;
}

export interface Citation {
  from: string;
  snippets: Snippet[];
}

/** Places that cite `iri` or its parts, in document order. For a law, only those that name the law as a whole. */
export function incomingOf(rows: CitationRow[], iri: string, compare: (a: string, b: string) => number): Citation[] {
  const place = iri.slice(`${BASE}law/${lawIdOf(iri)}`.length);
  const found = new Map<string, Map<number, Snippet>>();
  for (const [to, path, start, before, match, after] of rows) {
    if (to !== place && !(place && to.startsWith(`${place}/`))) continue;
    const source = BASE + path;
    const snippets = found.get(source) ?? new Map<number, Snippet>();
    found.set(source, snippets.set(start, { source, before, match, after }));
  }
  return [...found]
    .sort(([a], [b]) => compare(a, b))
    .map(([from, s]) => ({ from, snippets: [...s].sort(([a], [b]) => a - b).map(([, v]) => v) }));
}
