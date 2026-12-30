// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The text of one article as the search reads it, apart from the RDF: a result page needs 20
// articles from as many laws, and loading those laws in full takes many seconds.
import { BASE } from "../vocab.ts";
import { fold } from "./index.ts";

export const DOCS_PER_FILE = 50;

export interface Doc {
  /** IRI without its base */
  iri: string;
  caption?: string;
  /** Rest of the IRI of each part, and its text */
  parts: [path: string, text: string][];
}

/** A run of words short enough to read at a glance, exactly as the article has it, so that a search finds it */
export function clauseOf(doc: Doc): string | undefined {
  for (const [, text] of doc.parts) {
    const clause = text.split(/[、。（）「」\s]/).find((c) => c.length >= 8 && c.length <= 28);
    if (clause) return clause;
  }
}

export interface Snippet {
  source: string;
  before: string;
  match: string;
  after: string;
}
export interface Hit {
  article: string;
  caption?: string;
  snippet: Snippet;
}

const CONTEXT = 32;
export function snippet(source: string, text: string, start: number, match: string): Snippet {
  const end = start + match.length;
  return {
    source,
    before: (start > CONTEXT ? "…" : "") + text.slice(Math.max(0, start - CONTEXT), start),
    match,
    after: text.slice(end, end + CONTEXT) + (end + CONTEXT < text.length ? "…" : ""),
  };
}

/** Checks that an article really has all the terms, and shows where */
export function findInDoc(doc: Doc, terms: string[]): Hit | undefined {
  const fields = doc.parts.map(([path, text]) => ({ path, text, folded: fold(text) }));
  if (doc.caption) fields.push({ path: "", text: doc.caption, folded: fold(doc.caption) });
  if (!terms.every((t) => fields.some((f) => f.folded.includes(t)))) return undefined;
  const score = (f: { folded: string }) => terms.filter((t) => f.folded.includes(t)).length;
  const best = fields.reduce((a, b) => (score(b) > score(a) ? b : a));
  const term = terms.find((t) => best.folded.includes(t))!;
  const start = best.folded.indexOf(term);
  const article = BASE + doc.iri;
  return {
    article,
    caption: doc.caption,
    snippet: snippet(article + best.path, best.text, start, best.text.slice(start, start + term.length)),
  };
}

const MATCH_LENGTH = 200;
/** The first place in an article that fits a regular expression. It sees one paragraph or item at a time. */
export function findByRegex(doc: Doc, regex: RegExp): Hit | undefined {
  const article = BASE + doc.iri;
  const fields: [path: string, text: string][] = doc.caption ? [...doc.parts, ["", doc.caption]] : doc.parts;
  for (const [path, text] of fields) {
    const m = regex.exec(fold(text));
    if (!m?.[0]) continue;
    const match = text.slice(m.index, m.index + Math.min(m[0].length, MATCH_LENGTH));
    return { article, caption: doc.caption, snippet: snippet(article + path, text, m.index, match) };
  }
}
