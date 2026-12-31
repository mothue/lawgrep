// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Converts one law, as XML from the e-Gov law API v2, to RDF quads. One law is one named graph.
import { DOMParser, type Element } from "@xmldom/xmldom";
import { type Block, blocksOf, type Mark, textOf } from "./layout.ts";
import { literal, type NamedNode, namedNode, type Quad, quad } from "./quads.ts";
import { LawIndex, Resolver, type Unit } from "./refs.ts";
import { BASE, encodeIri, NS } from "./vocab.ts";


const RDF_TYPE = namedNode("http://www.w3.org/1999/02/22-rdf-syntax-ns#type");
const XSD_DATE = namedNode("http://www.w3.org/2001/XMLSchema#date");
const XSD_INTEGER = namedNode("http://www.w3.org/2001/XMLSchema#integer");
const XSD_BOOLEAN = namedNode("http://www.w3.org/2001/XMLSchema#boolean");
const term = (name: string) => namedNode(NS + name);

/** Numbered structural elements and the path segment each gets in an IRI */
const STRUCTURE: Record<string, string> = {
  Part: "part",
  Chapter: "chapter",
  Section: "section",
  Subsection: "subsection",
  Division: "division",
  Article: "art",
  Paragraph: "para",
  Item: "item",
};
for (let i = 1; i <= 10; i++) STRUCTURE[`Subitem${i}`] = `sub${i}`;

const children = (el: Element): Element[] =>
  Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1);
const child = (el: Element, tag: string) => children(el).find((c) => c.tagName === tag);

export function convertLaw(xml: string, index: LawIndex, formerNames: string[] = []): Quad[] {
  const root = new DOMParser().parseFromString(xml, "text/xml").documentElement;
  const info = root && child(root, "law_info");
  const revision = root && child(root, "revision_info");
  const body = root?.getElementsByTagName("LawBody")[0];
  if (!info || !revision || !body) throw new Error("e-Gov法令API v2 の law_data 応答ではありません");

  const meta = (el: Element, tag: string) => child(el, tag)?.textContent?.trim() ?? "";
  const lawId = meta(info, "law_id");
  if (!lawId) throw new Error("law_id がありません");

  const law = namedNode(`${BASE}law/${lawId}`);
  const quads: Quad[] = [];
  const used = new Set<string>([law.value]);
  const units: Unit[] = [];

  const add = (s: NamedNode, p: string, o: NamedNode) => quads.push(quad(s, term(p), o, law));
  const addText = (s: NamedNode, p: string, v: string, type?: NamedNode) => {
    if (v) quads.push(quad(s, term(p), type ? literal(v, type) : literal(v), law));
  };
  /** 抄: e-Gov has only a part of it */
  const addAbridged = (s: NamedNode, el: Element) => {
    if (el.getAttribute("Extract") === "true") addText(s, "abridged", "true", XSD_BOOLEAN);
  };
  /** How to show the texts, for the page only: see layout.ts */
  const addJson = (s: NamedNode, p: string, v: unknown[]) => addText(s, p, v.length ? JSON.stringify(v) : "");
  const node = (path: string, type: string, parent?: NamedNode): NamedNode => {
    // If the source repeats a number, keep the two apart instead of merging them
    let iri = path;
    for (let n = 2; used.has(iri); n++) iri = `${path}~${n}`;
    used.add(iri);
    const s = namedNode(iri);
    quads.push(quad(s, RDF_TYPE, term(type), law));
    if (parent) add(s, "partOf", parent);
    return s;
  };

  quads.push(quad(law, RDF_TYPE, term("Law"), law));
  addText(law, "lawId", lawId);
  addText(law, "lawNum", meta(info, "law_num"));
  addText(law, "lawType", meta(info, "law_type"));
  addText(law, "promulgated", meta(info, "promulgation_date"), XSD_DATE);
  addText(law, "title", meta(revision, "law_title"));
  addText(law, "titleKana", meta(revision, "law_title_kana"));
  for (const name of formerNames) addText(law, "formerName", name);
  addText(law, "abbrev", meta(revision, "abbrev"));
  addText(law, "category", meta(revision, "category"));
  addText(law, "revisionId", meta(revision, "law_revision_id"));
  addText(law, "enforced", meta(revision, "amendment_enforcement_date"), XSD_DATE);
  addText(law, "repealStatus", meta(revision, "repeal_status"));
  addText(law, "lastAmendLawId", meta(revision, "amendment_law_id"));
  addText(law, "lastAmendLawNum", meta(revision, "amendment_law_num"));
  addText(law, "lastAmendLawTitle", meta(revision, "amendment_law_title"));
  if (meta(revision, "amendment_law_num")) addText(law, "lastAmendPromulgated", meta(revision, "amendment_promulgate_date"), XSD_DATE);

  /**
   * Converts the children of `el` in order.
   * at.scope: what article IRIs hang from (the law, or one 附則). Article numbers run through
   * the whole law, so chapters are not part of an article's IRI.
   * path: what the IRIs of other children hang from
   */
  function walk(el: Element, self: NamedNode, at: Omit<Unit, "iri" | "text">, path: string) {
    const extra: string[] = [];
    const layout: Block[] = [];
    const marks: Mark[] = [];
    let text = "";
    for (const c of children(el)) {
      const tag = c.tagName;
      const segment = STRUCTURE[tag];
      if (segment) {
        const num = c.getAttribute("Num") || "1";
        const id = num.replaceAll(":", "-");
        const from = tag === "Article" ? at.scope : path;
        const s = node(`${from}/${segment}/${id}`, tag.replace(/\d+$/, ""), self);
        addText(s, "num", num);
        if (c.getAttribute("Delete") === "true") addText(s, "deleted", "true", XSD_BOOLEAN);
        const level = { Article: "article", Paragraph: "para", Item: "item" }[tag];
        walk(c, s, level ? { ...at, [level]: id } : at, s.value);
      } else if (tag === "MainProvision") {
        addAbridged(self, c);
        walk(c, self, at, path);
      } else if (tag === "SupplProvision") {
        const amend = c.getAttribute("AmendLawNum");
        const s = node(`${law.value}/suppl/${encodeIri(amend || "original")}`, "SupplProvision", self);
        addText(s, "amendLawNum", amend ?? "");
        addAbridged(s, c);
        walk(c, s, { scope: s.value, suppl: amend ? "amending" : "original" }, s.value);
      } else if (/^(SupplProvision)?Appdx/.test(tag) || tag === "Preamble" || tag === "EnactStatement") {
        const type = tag === "Preamble" || tag === "EnactStatement" ? tag : "Appendix";
        const index = children(el).filter((x) => x.tagName === tag).indexOf(c) + 1;
        const s = node(`${path}/${tag}/${index}`, type, self);
        const title = child(c, `${tag}Title`);
        if (title) addText(s, "title", textOf(title));
        const marks: Mark[] = [];
        addText(s, "text", textOf(c, marks));
        if (type !== "Appendix") addJson(s, "marks", marks);
        else addJson(s, "layout", children(c).filter((x) => x !== title).flatMap((x) => blocksOf(x)));
      } else if (tag === "LawTitle" || tag === "TOC") {
        // The title is in the metadata, and the table of contents repeats the headings
      } else if (tag === `${el.tagName}Title` || tag === "ParagraphNum" || tag === "SupplProvisionLabel") {
        addText(self, "title", textOf(c));
      } else if (tag === `${el.tagName}Caption`) {
        const own: Mark[] = [];
        addText(self, "caption", textOf(c, own));
        addJson(self, "captionMarks", own);
      } else if (tag === `${el.tagName}Sentence`) {
        const own: Mark[] = [];
        const more = textOf(c, own);
        marks.push(...own.map((m) => ({ ...m, at: m.at + text.length })));
        text += more;
      } else {
        extra.push(textOf(c)); // tables, lists, figures
        layout.push(...blocksOf(c));
      }
    }
    addText(self, "text", text);
    if (text) units.push({ ...at, iri: self.value, text });
    addText(self, "extraText", extra.filter(Boolean).join("\n"));
    addJson(self, "marks", marks);
    addJson(self, "layout", layout);
  }
  walk(body, law, { scope: law.value }, law.value);

  // A child's text can be visited before its parent's, so restore document order
  const order = new Map([...used].map((iri, i) => [iri, i]));
  // IRIs sort as text (第148条 before 第28条), so queries need something to ORDER BY
  for (const [iri, i] of order) addText(namedNode(iri), "sortKey", `${lawId}-${String(i).padStart(6, "0")}`);
  units.sort((a, b) => order.get(a.iri)! - order.get(b.iri)!);
  const resolver = new Resolver(law.value, (id) => `${BASE}law/${id}`, index, new Set(used));
  for (const unit of units) {
    const from = namedNode(unit.iri);
    resolver.resolve(unit).forEach((ref, i) => {
      const s = node(`${unit.iri}/ref/${i + 1}`, "Reference");
      add(s, "source", from);
      addText(s, "sourceText", ref.text);
      addText(s, "start", String(ref.start), XSD_INTEGER);
      addText(s, "kind", ref.kind ?? "");
      addText(s, "unresolved", ref.reason ?? "");
      if (ref.openRange) addText(s, "openRange", "true", XSD_BOOLEAN);
      if (ref.dated) addText(s, "dated", "true", XSD_BOOLEAN);
      if (ref.otherVersion) addText(s, "otherVersion", "true", XSD_BOOLEAN);
      for (const target of ref.targets) {
        add(s, "target", namedNode(target));
        // The plain link promises that the target is the provision meant
        if (!ref.dated) add(from, "refersTo", namedNode(target));
      }
    });
  }
  return quads;
}
