// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { beforeAll, expect, test } from "bun:test";
import { DOMParser, type Element } from "@xmldom/xmldom";
import { Store } from "oxigraph";
import { convertLaw } from "../src/law/convert.ts";
import { textOf } from "../src/law/layout.ts";
import { nquadsOf } from "../src/law/quads.ts";
import { LawIndex } from "../src/law/refs.ts";
import { BASE, NS } from "../src/law/vocab.ts";
import lawList from "./fixtures/law-index.json";

const IDS = ["415AC0000000057", "415CO0000000507", "428M60020000003"];
const ACT = `${BASE}law/${IDS[0]}`;
const xml: Record<string, string> = {};
const store = new Store();
const index = new LawIndex(lawList);

beforeAll(async () => {
  for (const id of IDS) {
    xml[id] = await Bun.file(`${import.meta.dir}/fixtures/${id}.xml`).text();
    store.load(nquadsOf(convertLaw(xml[id]!, index)).join("\n"), { format: "application/n-quads" });
  }
});

const select = (where: string) =>
  (store.query(`PREFIX : <${NS}> SELECT ?x WHERE { ${where} } ORDER BY ?x`, {
    use_default_graph_as_union: true,
  }) as Map<string, { value: string }>[]).map((r) => r.get("x")!.value);

test("one named graph per law, with metadata", () => {
  expect(select("GRAPH ?x { ?x a :Law }")).toEqual(IDS.map((id) => `${BASE}law/${id}`));
  expect(select(`<${ACT}> :title ?x`)).toEqual(["個人情報の保護に関する法律"]);
});

test("finds articles, paragraphs and items by URI", () => {
  expect(select(`<${ACT}/art/2> :caption ?x`)).toEqual(["（定義）"]);
  expect(select(`<${ACT}/art/2/para/1/item/2> :text ?x`)).toEqual(["個人識別符号が含まれるもの"]);
  expect(select(`<${BASE}law/${IDS[2]}/art/45_2> :title ?x`)).toEqual(["第四十五条の二"]);
});

test("keeps article 1 of the main provision and of each supplementary provision apart", () => {
  expect(select(`<${ACT}/art/1> :title ?x`)).toEqual(["第一条"]);
  expect(select(`?x a :Article ; :num "1" ; :partOf/a :SupplProvision . FILTER(STRSTARTS(STR(?x), "${ACT}/"))`).length)
    .toBe(21);
});

test("follows partOf through chapters", () => {
  expect(select(`?x a :Article ; :partOf+ <${ACT}> . FILTER NOT EXISTS { ?x :partOf+/a :SupplProvision }`).length)
    .toBe(185);
});

test("loses no text", () => {
  for (const id of IDS) {
    const body = new DOMParser().parseFromString(xml[id]!, "text/xml").getElementsByTagName("LawBody")[0]!;
    for (const tag of ["TOC", "LawTitle"]) {
      for (const el of Array.from(body.getElementsByTagName(tag)) as Element[]) el.parentNode!.removeChild(el);
    }
    const chars = (s: string) => [...s.replace(/\s/g, "")].sort().join("");
    const lawGraph = convertLaw(xml[id]!, index);
    const appendix = new Set(lawGraph.filter((q) => q.object.value === `${NS}Appendix`).map((q) => q.subject.value));
    const converted = lawGraph
      .filter((q) => ["title", "caption", "text", "extraText"].some((p) => q.predicate.value === NS + p))
      .filter((q) => q.subject.value !== `${BASE}law/${id}`)
      .filter((q) => !(appendix.has(q.subject.value) && q.predicate.value === `${NS}title`)) // also part of its text
      .map((q) => q.object.value)
      .join("");
    expect(chars(converted)).toBe(chars(textOf(body)));
  }
});

test("rejects XML that is not from the law API", () => {
  expect(() => convertLaw("<html/>", index)).toThrow();
});

test("finds what cites a provision, across laws", () => {
  const rows = select(`?x :refersTo <${ACT}/art/28/para/1>`);
  expect(rows).toContain(`${BASE}law/${IDS[2]}/art/15/para/1`);
});

test("every target of a reference exists, for laws that are converted", () => {
  const missing = select(`?r :target ?x . FILTER NOT EXISTS { ?x a ?type }
    FILTER(${IDS.map((id) => `STRSTARTS(STR(?x), "${BASE}law/${id}/")`).join(" || ")})`);
  expect(missing).toEqual([]);
});

test("a reference has either targets or a reason for having none", () => {
  expect(select("?x a :Reference . FILTER(EXISTS { ?x :target ?t } = EXISTS { ?x :unresolved ?r })")).toEqual([]);
});

test("records abridgement, the last amendment and former names", () => {
  const law = `<law_data_response><law_info><law_id>1</law_id></law_info><revision_info><law_title>新法</law_title><amendment_promulgate_date>2026-01-02</amendment_promulgate_date><amendment_law_id>2</amendment_law_id><amendment_law_num>令和八年法律第二号</amendment_law_num><amendment_law_title>旧法の一部を改正する法律</amendment_law_title></revision_info><law_full_text><Law><LawBody><MainProvision/><SupplProvision Extract="true"/><SupplProvision AmendLawNum="甲" Extract="false"/><SupplProvision AmendLawNum="乙" Extract="true"/></LawBody></Law></law_full_text></law_data_response>`;
  const quads = convertLaw(law, index, ["旧法", "旧旧法"]);
  const of = (p: string) => quads.filter((q) => q.predicate.value === NS + p).map((q) => [q.subject.value.slice(BASE.length), q.object.value]);
  expect(of("abridged")).toEqual([["law/1/suppl/original", "true"], ["law/1/suppl/乙", "true"]]);
  expect(of("formerName").map(([, name]) => name)).toEqual(["旧法", "旧旧法"]);
  expect(["lastAmendLawId", "lastAmendLawNum", "lastAmendLawTitle", "lastAmendPromulgated"].map((p) => of(p)[0]?.[1])).toEqual(["2", "令和八年法律第二号", "旧法の一部を改正する法律", "2026-01-02"]);
});
