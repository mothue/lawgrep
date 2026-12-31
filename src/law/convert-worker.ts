// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Converts one law at a time for scripts/convert.ts, which runs several of these in parallel.
import { basename } from "node:path";
import { citationsOf } from "./cited.ts";
import { convertLaw } from "./convert.ts";
import type { FormerNames } from "./former.ts";
import { type LawEntry, LawIndex } from "./refs.ts";
import { nquadsOf } from "./quads.ts";
import type { Doc } from "./search/doc.ts";
import { pairsOf } from "./search/index.ts";
import { BASE, NS } from "./vocab.ts";
import { articleOf } from "./label.ts";

export interface Converted {
  file: string;
  id: string;
  type: string;
  title: string;
  abbrevs: string[];
  /** How the title is read, in hiragana */
  kana: string;
  num: string;
  /** Day it was promulgated, as YYYY-MM-DD */
  promulgated: string;
  quads: number;
  /** The law's metadata and links as N-Quads: what the page loads for every law */
  base: string;
  /** Counts per kind of reference and per reason for not resolving one */
  tally: Record<string, number>;
  /** Hashes of the IRIs that exist, to find links that lead nowhere */
  nodes: Uint32Array;
  targets: string[];
  /** Provisions the plain links lead to, repeated as often as cited */
  cited: string[];
  /** By the ID of the cited law: CitationRow[] as deflated JSON, for the same reason as below */
  citations: [id: string, rows: Uint8Array][];
  /** `text` is a Doc as deflated JSON, to keep the texts of all laws in memory at once */
  docs: { iri: string; pairs: Uint32Array; text: Uint8Array }[];
  /** Bytes of the law's own file */
  size: number;
  /** Letters of its text, as far as `docs` have it, without captions and spaces */
  letters: number;
  /** Articles of the main provision, without the deleted ones */
  articles: number;
}
/** A range of deleted articles is one entry that says 削除 and nothing else */
export const articlesIn = (docs: Iterable<Doc>) => [...docs].filter((d) => /^law\/\w+\/art\//.test(d.iri) && d.parts.map(([, text]) => text).join("").trim() !== "削除").length;

export const hashIri = (iri: string) => Bun.hash.xxHash32(iri);
const LAWS = "data/site/laws";

let index: LawIndex;
let formerNames: FormerNames = {};

async function convert(file: string): Promise<Converted> {
  const quads = convertLaw(await Bun.file(file).text(), index, formerNames[basename(file, ".xml")]);
  const law = quads[0]!.subject.value;
  const id = law.slice(`${BASE}law/`.length);

  const properties: Record<string, string> = {};
  const tally: Record<string, number> = {};
  const count = (k: string) => (tally[k] = (tally[k] ?? 0) + 1);
  const nodes = new Set<string>();
  const targets = new Set<string>();
  const cited: string[] = [];
  const docs = new Map<string, Doc>();
  let letters = 0;
  for (const { subject, predicate, object } of quads) {
    const s = subject.value;
    const p = predicate.value.startsWith(NS) ? predicate.value.slice(NS.length) : "";
    if (s === law) properties[p] = object.value;
    if (p === "kind" || p === "unresolved") count(`${p} ${object.value}`);
    else if (p === "sourceText") count("references");
    else if (p === "target") targets.add(object.value);
    else if (p === "refersTo") {
      // Naming a law says nothing about how much one of its provisions is used
      if (object.value.includes("/", `${BASE}law/`.length)) cited.push(object.value);
    }
    else if (p === "sortKey") nodes.add(s);
    // The 附則 of amending laws are left out: they are long, and rarely what one looks for
    else if ((p === "text" || p === "extraText" || p === "caption") && !/\/suppl\/(?!original)/.test(s)) {
      const article = articleOf(s);
      const doc = docs.get(article) ?? { iri: article.slice(BASE.length), parts: [] };
      docs.set(article, doc);
      if (p === "caption" && s === article) doc.caption = object.value;
      else doc.parts.push([s.slice(article.length), object.value]);
      if (p !== "caption") letters += object.value.replace(/\s/g, "").length;
    }
  }

  const lines = nquadsOf(quads);
  const zipped = Bun.gzipSync(new TextEncoder().encode(`${lines.join("\n")}\n`));
  await Bun.write(`${LAWS}/${id}.nq.gz`, zipped);
  const base = lines.filter((l) => l.startsWith(`<${law}> `) || l.includes(`> <${NS}refersTo> <`));
  return {
    file,
    id,
    type: properties.lawType ?? "",
    title: properties.title ?? "",
    abbrevs: (properties.abbrev ?? "").split(/[,、，]/).filter(Boolean),
    kana: properties.titleKana ?? "",
    num: properties.lawNum ?? "",
    promulgated: properties.promulgated ?? "",
    quads: lines.length,
    base: `${base.join("\n")}\n`,
    tally,
    nodes: Uint32Array.from(nodes, hashIri),
    targets: [...targets],
    cited,
    citations: [...citationsOf(quads)].map(([to, rows]) => [to, Bun.deflateSync(new TextEncoder().encode(JSON.stringify(rows)))]),
    docs: [...docs].map(([iri, doc]) => ({
      iri,
      pairs: pairsOf([doc.caption ?? "", ...doc.parts.map(([, text]) => text)]),
      text: Bun.deflateSync(new TextEncoder().encode(JSON.stringify(doc)), { level: 1 }),
    })),
    size: zipped.length,
    letters,
    articles: articlesIn(docs.values()),
  };
}

if (!Bun.isMainThread) {
  self.onmessage = async ({ data }: MessageEvent<{ index: LawEntry[]; formerNames: FormerNames } | { file: string }>) => {
    if ("index" in data) {
      index = new LawIndex(data.index);
      formerNames = data.formerNames;
      return;
    }
    try {
      self.postMessage(await convert(data.file));
    } catch (e) {
      self.postMessage({ file: data.file, error: String(e) });
    }
  };
}
