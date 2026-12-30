// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Runs queries against an Oxigraph store. Shared by the browser worker and the tests, so it
// takes the store as an argument instead of importing one build of Oxigraph.
import type { Quad, Store, Term } from "oxigraph";
import { BASE, NS } from "../law/vocab.ts";
import type { Block, Mark } from "../law/layout.ts";
import { type Snippet, snippet } from "../law/search/doc.ts";
import { articleOf, lawIdOf } from "../law/label.ts";

export interface Cell {
  type: "iri" | "literal" | "other";
  value: string;
  /** For a :Reference, the words around it in the citing text */
  snippet?: Snippet;
}
export interface Table {
  columns: string[];
  rows: (Cell | undefined)[][];
  /** Rows found; `rows` holds only the first MAX_ROWS */
  total: number;
}
export interface Provision {
  /** What was asked for */
  iri: string;
  /** What `body` shows: the whole article when one of its paragraphs or items was asked for */
  root: string;
  type: string;
  properties: Record<string, string>;
  /** What is known of the law it belongs to: number, dates and so on */
  law: Record<string, string>;
  /** The article and everything under it, or the direct parts of a law or chapter */
  body: Part[];
  isOutline: boolean;
  /** Provisions that `iri` and its parts cite */
  outgoing: string[];
}
/** A place that cites a provision, with the words around each citation when its law is loaded */
export interface Citation {
  from: string;
  snippets: Snippet[];
}
export interface Part {
  iri: string;
  depth: number;
  title?: string;
  caption?: string;
  text?: string;
  extraText?: string;
  marks?: Mark[];
  captionMarks?: Mark[];
  layout?: Block[];
  refs: InlineRef[];
}
/** A reference found in a part's text, by character position */
export interface InlineRef {
  start: number;
  length: number;
  targets: string[];
  unresolved?: string;
  /** Written for the text of another day, so the target is only what has the number now */
  dated?: "suppl" | "otherVersion";
}
/** A line of a law's table of contents */
export interface TocEntry {
  iri: string;
  /** The chapter or 附則 it is in, or the law */
  parent: string;
  type: string;
  title?: string;
  caption?: string;
  /** 抄: e-Gov has only a part of it */
  isAbridged?: boolean;
}
export interface Preview {
  iri: string;
  title: string;
  text: string;
}

export const MAX_ROWS = 1000;
const PREFIXES: Record<string, string> = {
  "": NS,
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
};

/** Declarations for the prefixes the query uses without declaring. They go on line 1, so line numbers stay right. */
function prologue(query: string) {
  const missing = Object.entries(PREFIXES).filter(
    ([name]) => !new RegExp(`^\\s*PREFIX\\s+${name}:`, "im").test(query),
  );
  return missing.map(([name, iri]) => `PREFIX ${name}: <${iri}> `).join("");
}

/** Laws a query names, whose full text must be loaded before it runs */
export const lawsIn = (query: string) => [
  ...new Set(Array.from(query.matchAll(/\blaw\/([0-9A-Z]{15})(?![0-9A-Z])/g), (m) => m[1]!)),
];

function run(store: Store, query: string) {
  const added = prologue(query);
  try {
    return store.query(added + query, { base_iri: BASE, use_default_graph_as_union: true });
  } catch (e) {
    // Oxigraph lists every token it would have accepted; the place is what helps
    const at = /^error at (\d+):(\d+): /.exec(e instanceof Error ? e.message : "");
    if (!at) throw e;
    const [line, column] = [Number(at[1]), Number(at[2])];
    throw new Error(`構文エラー: ${line}行目の${line === 1 ? Math.max(1, column - added.length) : column}文字目付近`);
  }
}

const cell = (term: Term | undefined): Cell | undefined =>
  term && {
    type: term.termType === "NamedNode" ? "iri" : term.termType === "Literal" ? "literal" : "other",
    value: term.termType === "Quad" ? term.toString() : term.value,
  };

export function runQuery(store: Store, query: string): Table {
  const result = run(store, query);
  if (typeof result === "boolean") {
    return { columns: ["結果"], rows: [[{ type: "literal", value: String(result) }]], total: 1 };
  }
  if (typeof result === "string") throw new Error("想定外の結果形式");
  if (result.length && !(result[0] instanceof Map)) {
    const quads = result as Quad[];
    return {
      columns: ["主語", "述語", "目的語"],
      rows: withSnippets(store, quads.slice(0, MAX_ROWS).map((q) => [cell(q.subject), cell(q.predicate), cell(q.object)])),
      total: quads.length,
    };
  }
  const solutions = result as Map<string, Term>[];
  // Solutions carry only bound variables, in no useful order: use the order of the query
  const names = new Set(solutions.flatMap((s) => [...s.keys()]));
  const written = Array.from(query.matchAll(/[?$]([\p{L}\p{N}_]+)/gu), (m) => m[1]!);
  const columns = [...new Set([...written.filter((n) => names.has(n)), ...names])];
  return {
    columns,
    rows: withSnippets(store, solutions.slice(0, MAX_ROWS).map((s) => columns.map((c) => cell(s.get(c))))),
    total: solutions.length,
  };
}

const select = (store: Store, query: string) => run(store, query) as Map<string, Term>[];

function withSnippets(store: Store, rows: (Cell | undefined)[][]) {
  for (const c of rows.flat()) {
    if (c?.type !== "iri" || !isSafeIri(c.value) || !/\/ref\/\d+$/.test(c.value)) continue;
    const [r] = select(store, `SELECT * { <${c.value}> :source ?from ; :start ?start ; :sourceText ?match . ?from :text ?text }`);
    if (r) c.snippet = snippet(r.get("from")!.value, r.get("text")!.value, Number(r.get("start")!.value), r.get("match")!.value);
  }
  return rows;
}

const OUTLINE = new Set(["Law", "Part", "Chapter", "Section", "Subsection", "Division"]);

/** IRIs can come from a link someone else made, and they go into queries below */
const isSafeIri = (iri: string) => iri.startsWith(`${BASE}law/`) && !/[\s<>"{}|\\^`]/.test(iri);

/** Parts at the end of `path` from `root`, with their texts, in document order */
function getParts(store: Store, root: string, path: ":partOf" | ":partOf*"): Part[] {
  const parts = new Map<string, Part & { key: string }>();
  for (const row of select(store,
    `SELECT ?x ?key ?p ?v { ?x ${path} <${root}> ; :sortKey ?key .
      OPTIONAL { ?x ?p ?v FILTER(?p IN (:title, :caption, :text, :extraText, :marks, :captionMarks, :layout)) } }`,
  )) {
    const iri = row.get("x")!.value;
    let part = parts.get(iri);
    if (!part) {
      const depth = path === ":partOf" ? 0 : (iri.split("/").length - root.split("/").length) / 2;
      parts.set(iri, (part = { iri, key: row.get("key")!.value, depth, refs: [] }));
    }
    const p = row.get("p")?.value.slice(NS.length) as "title" | "caption" | "text" | "extraText" | "marks" | "captionMarks" | "layout" | undefined;
    const value = row.get("v")?.value;
    if (p === "marks" || p === "captionMarks" || p === "layout") part[p] = JSON.parse(value!);
    else if (p) part[p] = value;
  }
  return [...parts.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

function addRefs(store: Store, root: string, parts: Part[]) {
  const byIri = new Map(parts.map((p) => [p.iri, p]));
  const refs = new Map<string, InlineRef>();
  for (const row of select(store,
    `SELECT * { ?x :partOf* <${root}> . ?ref :source ?x ; :start ?start ; :sourceText ?match .
      OPTIONAL { ?ref :target ?target } OPTIONAL { ?ref :unresolved ?why } OPTIONAL { ?ref :dated ?dated } OPTIONAL { ?ref :otherVersion ?version } }`,
  )) {
    const id = row.get("ref")!.value;
    let ref = refs.get(id);
    if (!ref) {
      ref = {
        start: Number(row.get("start")!.value),
        length: row.get("match")!.value.length,
        targets: [],
        unresolved: row.get("why")?.value,
        dated: row.has("version") ? "otherVersion" : row.has("dated") ? "suppl" : undefined,
      };
      refs.set(id, ref);
      byIri.get(row.get("x")!.value)?.refs.push(ref);
    }
    const target = row.get("target")?.value;
    if (target) ref.targets.push(target);
  }
  for (const p of parts) p.refs.sort((a, b) => a.start - b.start);
  for (const r of refs.values()) r.targets.sort(compareIris);
}

/** Places that cite `iri` or its parts, in document order */
export function getIncoming(store: Store, iri: string): Citation[] {
  if (!isSafeIri(iri)) return [];
  const found = new Map<string, Map<number, Snippet>>();
  // A law we know only by its links has no :Reference and no text
  for (const row of select(store,
    `SELECT DISTINCT ?from ?start ?match ?text { ?to :partOf* <${iri}> . ?from :refersTo ?to .
      OPTIONAL { ?ref :source ?from ; :target ?to ; :start ?start ; :sourceText ?match . ?from :text ?text } }`,
  )) {
    const from = row.get("from")!.value;
    const snippets = found.get(from) ?? new Map<number, Snippet>();
    found.set(from, snippets);
    const start = Number(row.get("start")?.value);
    if (row.has("text")) snippets.set(start, snippet(from, row.get("text")!.value, start, row.get("match")!.value));
  }
  return [...found]
    .sort(([a], [b]) => compareIris(a, b))
    .map(([from, s]) => ({ from, snippets: [...s].sort(([a], [b]) => a - b).map(([, v]) => v) }));
}

function readNode(store: Store, iri: string) {
  const properties: Record<string, string> = {};
  let type = "";
  for (const row of select(store, `SELECT ?p ?o { <${iri}> ?p ?o }`)) {
    const p = row.get("p")!.value;
    const o = row.get("o")!;
    if (p.startsWith(NS) && o.termType === "Literal") properties[p.slice(NS.length)] = o.value;
    else if (p === `${PREFIXES.rdf}type`) type = o.value.slice(NS.length);
  }
  return { type, properties };
}

export function getProvision(store: Store, iri: string): Provision | undefined {
  if (!isSafeIri(iri)) return undefined;
  const { type, properties } = readNode(store, iri);
  if (!type) return undefined;

  const isOutline = OUTLINE.has(type);
  const root = isOutline ? iri : articleOf(iri);
  const body = getParts(store, root, isOutline ? ":partOf" : ":partOf*");
  if (!isOutline) addRefs(store, root, body);
  const isInside = (p: Part) => p.iri === iri || p.iri.startsWith(`${iri}/`);
  const outgoing = new Set(body.filter(isInside).flatMap((p) => p.refs).filter((r) => !r.dated).flatMap((r) => r.targets));
  return {
    iri,
    root,
    type,
    properties,
    law: readNode(store, `${BASE}law/${lawIdOf(iri)}`).properties,
    isOutline,
    body,
    outgoing: [...outgoing].sort(compareIris),
  };
}

/** Chapters, articles, 附則 and whatever else stands directly under the law, in document order */
export function getToc(store: Store, lawId: string): TocEntry[] {
  const law = `${BASE}law/${lawId}`;
  if (!isSafeIri(law)) return [];
  return select(store,
    `SELECT * { GRAPH <${law}> { ?x :partOf ?parent ; :sortKey ?key ; a ?type .
      FILTER(?parent = <${law}> || ?type IN (:Part, :Chapter, :Section, :Subsection, :Division, :Article))
      OPTIONAL { ?x :title ?title } OPTIONAL { ?x :caption ?caption } OPTIONAL { ?x :abridged ?abridged } } }`,
  )
    .sort((a, b) => (a.get("key")!.value < b.get("key")!.value ? -1 : 1))
    .map((row) => ({
      iri: row.get("x")!.value,
      parent: row.get("parent")!.value,
      type: row.get("type")!.value.slice(NS.length),
      title: row.get("title")?.value,
      caption: row.get("caption")?.value,
      ...(row.has("abridged") && { isAbridged: true }),
    }));
}

/** Laws that cite `iri`, those with the most citations first */
export function citingLaws(store: Store, iri: string): string[] {
  if (!isSafeIri(iri)) return [];
  const counts = new Map<string, number>();
  for (const row of select(store, `SELECT ?from { ?to :partOf* <${iri}> . ?from :refersTo ?to }`)) {
    const id = lawIdOf(row.get("from")!.value);
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

const PREVIEW_LENGTH = 240;
export function getPreview(store: Store, iri: string): Preview | undefined {
  if (!isSafeIri(iri)) return undefined;
  const parts = getParts(store, iri, ":partOf*");
  if (!parts.length) return undefined;
  const text = parts.map((p, i) => [i > 0 && p.title, p.text].filter(Boolean).join("　")).filter(Boolean).join("\n");
  return {
    iri,
    title: parts[0]!.caption ?? "",
    text: text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text,
  };
}

const ERAS = ["明治", "大正", "昭和", "平成", "令和"];
const RANK = ["Preamble", "EnactStatement", "part", "chapter", "section", "subsection", "division", "art", "para", "item"];

/** Document order, worked out from the IRI: numbers as numbers, 附則 by the date of their law */
export function compareIris(a: string, b: string): number {
  const [x, y] = [a.split("/"), b.split("/")];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    const [r, s] = [rank(x[i]!), rank(y[i]!)];
    if (r !== s) return r - s;
    const [m, n] = [numbers(x[i]!), numbers(y[i]!)];
    for (let j = 0; j < Math.max(m.length, n.length); j++) {
      if (m[j] !== n[j]) return (m[j] ?? -1) - (n[j] ?? -1);
    }
    return x[i]! < y[i]! ? -1 : 1;
  }
  return x.length - y.length;
}

function rank(segment: string) {
  const i = RANK.indexOf(segment);
  if (i >= 0) return i;
  return segment === "suppl" ? RANK.length : /Appdx/.test(segment) ? RANK.length + 1 : 0;
}

function numbers(segment: string): number[] {
  if (segment === "original") return [-1];
  const digits = segment.replace(/[〇一二三四五六七八九]/g, (c) => String("〇一二三四五六七八九".indexOf(c))).replace("元年", "1年");
  const era = ERAS.findIndex((e) => segment.startsWith(e));
  return [...(era >= 0 ? [era] : []), ...(digits.match(/\d+/g) ?? []).map(Number)];
}
