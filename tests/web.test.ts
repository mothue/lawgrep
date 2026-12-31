// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { beforeAll, expect, test } from "bun:test";
import { Store } from "oxigraph";
import { convertLaw } from "../src/law/convert.ts";
import { nquadsOf } from "../src/law/quads.ts";
import { LawIndex } from "../src/law/refs.ts";
import { type Doc, findInDoc } from "../src/law/search/doc.ts";
import { BASE } from "../src/law/vocab.ts";
import { citationsOf, type CitationRow, incomingOf } from "../src/law/cited.ts";
import { compareIris, getPreview, getProvision, getToc, lawsIn, runQuery } from "../src/web/engine.ts";
import { dateOf, label, lawIdOf } from "../src/law/label.ts";
import { parseQuery } from "../src/law/search/query.ts";
import { findLaws, locate, parseDate, rankLaws, splitScope, withScope } from "../src/law/locate.ts";
import { ancestorsOf, groupByArticle, neighboursOf, segmentsOf, sortLaws, treeOf } from "../src/web/statute.ts";
import { citedByQuery, SAMPLES } from "../src/web/samples.ts";
import lawList from "./fixtures/law-index.json";

const ACT = `${BASE}law/415AC0000000057`;
const store = new Store();
const rows: CitationRow[] = [];
const getIncoming = (iri: string) => incomingOf(rows, iri, compareIris);

beforeAll(async () => {
  const index = new LawIndex(lawList);
  for (const id of ["415AC0000000057", "415CO0000000507", "428M60020000003"]) {
    const quads = convertLaw(await Bun.file(`${import.meta.dir}/fixtures/${id}.xml`).text(), index);
    store.load(nquadsOf(quads).join("\n"), { format: "application/n-quads" });
    rows.push(...(citationsOf(quads).get(lawIdOf(ACT)!) ?? []));
  }
});

test.each(SAMPLES.map((s) => [s.name, s.query] as const))("the sample query %s has results", (_, query) => {
  const table = runQuery(store, query);
  expect(table.total).toBeGreaterThan(0);
  expect(table.rows.every((r) => r.length === table.columns.length)).toBe(true);
});

test("columns follow the query, and those without a value stay empty", () => {
  const { columns, rows } = runQuery(store, `SELECT ?b ?a WHERE { <${ACT}> :title ?a OPTIONAL { <${ACT}/art/1> :title ?b } }`);
  expect(columns).toEqual(["b", "a"]);
  expect(rows[0]!.map((c) => c?.value)).toEqual(["第一条", "個人情報の保護に関する法律"]);
});

test("ASK and CONSTRUCT become tables too", () => {
  expect(runQuery(store, "ASK { ?x a :Law }").rows[0]![0]!.value).toBe("true");
  expect(runQuery(store, "CONSTRUCT { ?x a :Law } WHERE { ?x a :Law }").total).toBe(3);
});

test("a PREFIX in the query wins over the built-in one", () => {
  expect(runQuery(store, `PREFIX : <http://example.com/>\nSELECT ?x { ?x a :Law }`).total).toBe(0);
});

test("reports syntax errors where they are in the query as typed", () => {
  expect(() => runQuery(store, "SELECT ?x WHERE { ?x a }")).toThrow("1行目の25文字目");
  expect(() => runQuery(store, "SELECT ?x WHERE {\n  ?x :title \n}")).toThrow("3行目の1文字目");
});

test("finds the law IDs in a query", () => {
  expect(lawsIn(`{ <law/415AC0000000057/art/1> ?p <${BASE}law/321CONSTITUTION> }`)).toEqual(["415AC0000000057", "321CONSTITUTION"]);
});

test("opening a paragraph shows the whole article, with the references of that paragraph only", () => {
  const p = getProvision(store, `${ACT}/art/28/para/1`)!;
  expect(p.root).toBe(`${ACT}/art/28`);
  expect(p.body.map((b) => b.iri.slice(ACT.length))).toEqual(["/art/28", "/art/28/para/1", "/art/28/para/2", "/art/28/para/3"]);
  const from = getIncoming(p.iri).map((i) => i.from.slice(BASE.length));
  expect(from.indexOf("law/415AC0000000057/art/28/para/2")).toBeLessThan(from.indexOf("law/415AC0000000057/art/148/para/3"));
  expect(p.outgoing).not.toContain(`${ACT}/art/28/para/1`); // 第2項の「前項」は含まない
});

test("positions of references point at their words in the text", () => {
  const wrong = runQuery(store, `SELECT ?ref { ?ref :source ?s ; :start ?start ; :sourceText ?t . ?s :text ?text
    FILTER(SUBSTR(?text, ?start + 1, STRLEN(?t)) != ?t) }`);
  expect(wrong.total).toBe(0);
  const [first] = getProvision(store, `${ACT}/art/28/para/2`)!.body[2]!.refs;
  expect(first).toMatchObject({ start: 11, length: 2, targets: [`${ACT}/art/28/para/1`] });
});

test("incoming references come with the words around them", () => {
  const incoming = getIncoming(`${ACT}/art/28/para/1`);
  const rule = incoming.find((i) => i.from.endsWith("428M60020000003/art/16/para/1"))!;
  expect(rule.snippets[0]).toMatchObject({ before: "法", match: "第二十八条第一項" });
});

test("the list of incoming references and the query offered for editing agree", () => {
  for (const path of ["/art/28/para/1", "/art/27", "/art/2/para/1/item/2"]) {
    const table = runQuery(store, citedByQuery(ACT + path));
    const rows = new Set(table.rows.map((r) => r[0]!.value));
    expect([...rows].sort()).toEqual(getIncoming(ACT + path).map((i) => i.from).sort());
    expect(table.rows.every((r) => r[1]!.snippet)).toBe(true);
  }
});

test("sortKey puts article 28 before article 148", () => {
  const rows = runQuery(store, `SELECT ?a { ?a a :Article ; :partOf+ <${ACT}> ; :sortKey ?k } ORDER BY ?k`).rows.map((r) => r[0]!.value);
  expect(rows).toEqual([...rows].sort(compareIris));
});

test("groups paragraphs, items and subitems by article", () => {
  const groups = groupByArticle([`${ACT}/art/2/para/1`, `${ACT}/art/2/para/1/item/1/sub1/1`, `${ACT}/art/3`], (i) => i);
  expect(groups.map((g) => g.articles.map((a) => [a.article.slice(ACT.length), a.items.length]))).toEqual([[["/art/2", 2], ["/art/3", 1]]]);
});

test("a preview has the text, and is nothing for a provision we do not have", () => {
  expect(getPreview(store, `${ACT}/art/28/para/1`)!.text).toStartWith("個人情報取扱事業者は");
  expect(getPreview(store, `${ACT}/art/999`)).toBeUndefined();
});

const LAWS = [
  { id: "415AC0000000057", names: ["個人情報の保護に関する法律", "個人情報保護法"] },
  { id: "428M60020000003", names: ["個人情報の保護に関する法律施行規則", "個人情報保護法施行規則"] },
  { id: "129AC0000000089", names: ["民法", "みんぽう"] },
  { id: "408AC0000000109", names: ["民事訴訟法"] },
];
test.each([
  ["個情法28条1項", "415AC0000000057/art/28/para/1"],
  ["個人情報保護法 第二十八条第一項", "415AC0000000057/art/28/para/1"],
  ["個情法施行規則２４条１項２号イ", "428M60020000003/art/24/para/1/item/2/sub1/1"],
  ["民法398条の2", "129AC0000000089/art/398_2"],
  ["民法の90条", "129AC0000000089/art/90"],
  ["民法90", "129AC0000000089/art/90"],
  ["民訴法3条の3第7号", "408AC0000000109/art/3_3/para/1/item/7"],
  ["個情法附則2条", "415AC0000000057/suppl/original/art/2"],
  ["29条", "415AC0000000057/art/29"],
  ["民法", "129AC0000000089"],
])("opens %s", (input, expected) => {
  expect(locate(input, LAWS, "415AC0000000057")).toEqual({ iri: `${BASE}law/${expected}` });
});

test("takes anything but a place or the exact name of a law as keywords", () => {
  expect(locate("外国 第三者", LAWS)).toBe("words");
  expect(locate("個人情報", LAWS)).toBe("words");
  expect(locate("架空法1条", LAWS, "415AC0000000057")).toBe("unknown");
  expect(rankLaws("個情法", LAWS)[0]).toBe("415AC0000000057");
});

test("checks that a hit really has all the words before quoting it", () => {
  const doc = { iri: "law/x/art/28", caption: "（外国への提供）", parts: [["", "総則"], ["/para/1", "あらかじめ外国の者の同意を得る"]] } satisfies Doc;
  expect(findInDoc(doc, ["外国", "同意"])).toEqual({
    article: `${BASE}law/x/art/28`,
    caption: "（外国への提供）",
    snippet: { source: `${BASE}law/x/art/28/para/1`, before: "あらかじめ", match: "外国", after: "の者の同意を得る" },
  });
  expect(findInDoc(doc, ["外国", "手数料"])).toBeUndefined();
});

test("a law lists its chapters and supplementary provisions in document order", () => {
  const p = getProvision(store, ACT)!;
  expect(p.isOutline).toBe(true);
  expect(p.body.slice(0, 2).map((b) => b.title)).toEqual(["第一章　総則", "第二章　国及び地方公共団体の責務等"]);
  const iris = p.body.map((b) => b.iri);
  expect(iris.findIndex((i) => i.endsWith("/suppl/original"))).toBe(8);
  expect(iris.at(-1)).toContain("AppdxTable");
});

test("a URI from a link cannot inject a query", () => {
  expect(getProvision(store, `${ACT}> ?p ?o } #`)).toBeUndefined();
  expect(getProvision(store, "https://example.com/")).toBeUndefined();
});

test("sorts article numbers as numbers", () => {
  const sorted = ["art/10", "art/2", "art/3_2", "art/3", "suppl/平成二七年九月九日", "suppl/平成一五年五月三〇日", "suppl/original"];
  expect(sorted.sort(compareIris)).toEqual([
    "art/2", "art/3", "art/3_2", "art/10", "suppl/original", "suppl/平成一五年五月三〇日", "suppl/平成二七年九月九日",
  ]);
});

test.each([
  ["/art/3_2/para/1/item/2/sub1/3", "個情法 第3条の2第1項第2号ハ"],
  ["/art/38-84", "個情法 第38条から第84条まで"],
  ["/suppl/original/art/1", "個情法 附則第1条"],
  ["", "個情法"],
])("names %s", (path, expected) => expect(label(ACT + path, () => "個情法")).toBe(expected));

test("the table of contents is in document order and tells an article's place and neighbours", () => {
  const toc = getToc(store, "415AC0000000057");
  expect(treeOf(toc)[0]).toMatchObject({ title: "第一章　総則", children: [{ title: "第一条", caption: "（目的）" }, {}, {}] });
  expect(ancestorsOf(toc, `${ACT}/art/28`).map((e) => e.iri.slice(ACT.length))).toEqual(["/chapter/4", "/chapter/4/section/2"]);
  const { previous, next } = neighboursOf(toc, `${ACT}/art/28`);
  expect([previous?.iri, next?.iri]).toEqual([`${ACT}/art/27`, `${ACT}/art/29`]);
  expect(neighboursOf(toc, `${ACT}/art/1`).previous).toBeUndefined();
  // The last article of the 本則 must not lead into a 附則
  const last = toc.filter((e) => e.type === "Article" && !e.iri.includes("/suppl/")).at(-1)!;
  expect(neighboursOf(toc, last.iri).next).toBeUndefined();
});

test("text cut at parentheses and references joins back to the original", () => {
  const text = "外国（本邦（国をいう。）の外。第一項において同じ。）にある者";
  const ref = { start: text.indexOf("第一項"), length: 3, targets: ["x"] };
  const out = segmentsOf(text, [ref]);
  expect(out.map((s) => s.text).join("")).toBe(text);
  expect(out.map((s) => [s.text, s.isAside])).toEqual([
    ["外国", false], ["（本邦（国をいう。）の外。", true], ["第一項", true], ["において同じ。）", true], ["にある者", false],
  ]);
  for (const p of getProvision(store, `${ACT}/art/28`)!.body) {
    expect(segmentsOf(p.text ?? "", p.refs).map((s) => s.text).join("")).toBe(p.text ?? "");
  }
});

test("sorts citing laws: the law itself, its orders and rules, then others by number of citations", () => {
  const names: Record<string, string[]> = { a: ["所得税法"], b: ["所得税法施行令"], c: ["地方税法"], d: ["租税特別措置法"] };
  const group = (lawId: string, n: number) => ({ lawId, articles: Array.from({ length: n }, () => ({ article: "", items: [] })) });
  const sorted = sortLaws([group("c", 1), group("d", 9), group("b", 2), group("a", 1)], "a", (id) => names[id]!);
  expect(sorted.map((g) => g.lawId)).toEqual(["a", "b", "d", "c"]);
});

test.each<[string, ReturnType<typeof splitScope>]>([
  ["民法: 損害賠償", { law: "129AC0000000089", words: "損害賠償" }],
  ["個情法：/外国.*提供/", { law: "415AC0000000057", words: "/外国.*提供/" }],
  ["408AC0000000109: 訴え", { law: "408AC0000000109", words: "訴え" }],
  // not a law, or a colon that belongs to the expression
  ["存在しない法: 損害", { words: "存在しない法: 損害" }],
  ["/民法:損害/", { words: "/民法:損害/" }],
  ["損害賠償", { words: "損害賠償" }],
])("reads the scope in %s", (text, expected) => {
  expect(splitScope(text, LAWS)).toEqual(expected);
  if (expected.law) expect(locate(text, LAWS)).toBe("words");
});

test("uses the law ID as scope when laws share a name", () => {
  const twins = [{ id: "a1", names: ["同名の規則"] }, { id: "b2", names: ["同名の規則"] }];
  expect(withScope("a1", "同名の規則", "罰則", twins)).toBe("同名の規則: 罰則");
  expect(withScope("b2", "同名の規則", "罰則", twins)).toBe("b2: 罰則");
});

test("finds laws by their reading", () => {
  expect(rankLaws("みんぽう", LAWS)).toEqual(["129AC0000000089"]);
  expect(locate("みんぽう709条", LAWS)).toEqual({ iri: expect.stringContaining("law/129AC0000000089/art/709") });
  // Letters picked from here and there are no reading
  expect(rankLaws("みう", LAWS)).toEqual([]);
});

test("finds law names by regular expression", () => {
  expect(findLaws("/^民/", parseQuery("/^民/"), LAWS)).toEqual(["129AC0000000089", "408AC0000000109"]);
});

test("writes dates as YYYY年MM月DD日", () => {
  expect(dateOf("2025-01-01")).toBe("2025年01月01日");
  expect(dateOf("1896-04-27")).toBe("1896年04月27日");
  expect(dateOf(new Date(2026, 0, 5, 0, 30).toISOString())).toBe("2026年01月05日");
});

test("finds laws by ID", () => {
  const law = (id: string) => ({ iri: `https://mothue.github.io/lawgrep/law/${id}` });
  const ids = [...LAWS, { id: "336M50001000040", names: ["無線機器型式検定規則"] }];
  expect(locate("336M50001000040", ids)).toEqual(law("336M50001000040"));
  expect(locate(" ３３６m50001000040 ", ids)).toEqual(law("336M50001000040"));
  expect(locate("129AC0000000089第709条", ids)).toEqual({ iri: `${law("129AC0000000089").iri}/art/709` });
  // Not finished yet: laws to choose from, but no law to open
  expect(rankLaws("336M5000", ids)).toEqual(["336M50001000040"]);
  expect(locate("336M5000", ids)).toBe("words");
  expect(locate("336M50001000041", ids)).toBe("words");
});

test.each([
  ["1961年12月26日", "1961-12-26"], ["1961-12-26", "1961-12-26"], ["昭和三十六年十二月二十六日", "1961-12-26"],
  ["令和元年5月1日", "2019-05-01"], ["２０２５/1/1", "2025-01-01"], ["昭和三十六年", undefined], ["民法709条", undefined],
])("reads the date %s", (text, date) => expect(parseDate(text)).toBe(date));

test("finds laws by number and by date of promulgation", () => {
  const laws = [
    { id: "a1", names: ["甲規則"], num: "昭和三十六年郵政省令第四十号", promulgated: "1961-12-26" },
    { id: "b2", names: ["乙規則"], num: "昭和三十六年郵政省令第四十一号", promulgated: "1961-12-26" },
  ];
  const iri = "https://mothue.github.io/lawgrep/law/a1";
  expect(locate("昭和三十六年郵政省令第四十号", laws)).toEqual({ iri });
  expect(locate("昭和36年郵政省令第40号", laws)).toEqual({ iri });
  expect(locate("昭和三十六年郵政省令第四十号第三条", laws)).toEqual({ iri: `${iri}/art/3` });
  expect(locate("1961年12月26日", laws)).toBe("words");
  expect(locate("昭和三十六年郵政省令第四十号第二項第三号", laws)).toEqual({ iri: `${iri}/para/2/item/3` });
  expect(rankLaws("1961年12月26日", laws)).toEqual(["a1", "b2"]);
  expect(rankLaws("1961年12月27日", laws)).toEqual([]);
});

test("what cites a law as a whole is kept apart from what cites its articles", () => {
  const some: CitationRow[] = [["", "law/1/art/2", 5, "", "民法", ""], ["/art/1", "law/1/art/3", 0, "", "第一条", ""], ["/art/10", "law/1/art/4", 0, "", "第十条", ""], ["/art/1/para/2", "law/1/art/10", 0, "", "第一条第二項", ""]];
  const from = (iri: string) => incomingOf(some, iri, compareIris).map((c) => c.from.slice(`${BASE}law/1`.length));
  expect(from(`${BASE}law/9`)).toEqual(["/art/2"]);
  expect(from(`${BASE}law/9/art/1`)).toEqual(["/art/3", "/art/10"]);
});

test("the number of a law that is not here leads to a search, not to a law with a similar number", () => {
  const laws = [{ id: "141M10000008013", names: ["明治四十一年内務省令第十三号（水害予防組合法ニ依ル予算調製ノ式六号）"], num: "明治四十一年内務省令第十三号" }];
  for (const input of ["明治四十一年内務省令第十六号", "明治41年内務省令第16号"]) {
    expect(locate(input, laws)).toBe("words");
    expect(rankLaws(input, laws)).toEqual([]);
    expect(locate(`${input}第3条`, laws)).toBe("unknown");
  }
  expect(locate("明治41年内務省令第13号", laws)).toEqual({ iri: `${BASE}law/141M10000008013` });
});
