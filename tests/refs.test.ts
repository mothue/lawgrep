// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { LawIndex, parseKanji, Resolver, type Unit } from "../src/law/refs.ts";

const LAW = "law/own";
const index = new LawIndex([
  { id: "civil", num: "明治二十九年法律第八十九号", title: "民法" },
  { id: "company", num: "平成十七年法律第八十六号", title: "会社法" },
  { id: "pi", num: "平成十五年法律第五十七号", title: "個人情報の保護に関する法律" },
]);

// Main provision: articles 1 to 9 and 3_2, each with 5 paragraphs of 5 items. 附則: articles 1 to 3.
const nodes = new Set<string>();
for (const a of ["1", "2", "3", "3_2", "4", "5", "6", "7", "8", "9"]) {
  nodes.add(`${LAW}/art/${a}`);
  for (let p = 1; p <= 5; p++) {
    nodes.add(`${LAW}/art/${a}/para/${p}`);
    for (let i = 1; i <= 5; i++) nodes.add(`${LAW}/art/${a}/para/${p}/item/${i}`);
  }
}
for (const s of ["original", "x"]) for (const a of ["1", "2", "3"]) nodes.add(`${LAW}/suppl/${s}/art/${a}`);

/** Resolves texts in order as article 5 paragraph 3, and shows the last one's links or reasons */
function refs(texts: string | string[], at: Partial<Unit> = {}) {
  const resolver = new Resolver(LAW, (id) => `law/${id}`, index, nodes);
  const unit = { iri: "", scope: LAW, article: "5", para: "3", ...at };
  return [texts].flat().map((text) => resolver.resolve({ ...unit, text })).at(-1)!
    .map((r) => r.reason ?? r.targets.map((t) => t.replace(/^law\//, "")).join(" "));
}

test.each([
  ["十", 10], ["二十一", 21], ["百二", 102], ["千百十三", 1113], ["二百四十四", 244],
])("reads the kanji number %s", (s, n) => expect(parseKanji(s)).toBe(n));

test.each<[string, string[]]>([
  // own law
  ["第三条の二第一項第二号の規定", ["own/art/3_2/para/1/item/2"]],
  ["第二条第四号に掲げる者", ["own/art/2/para/1/item/4"]],
  ["第一項の規定", ["own/art/5/para/1"]],
  ["前条及び次条第二項", ["own/art/4", "own/art/6/para/2"]],
  ["前二項の規定", ["own/art/5/para/1 own/art/5/para/2"]],
  ["前条についての第二条の適用", ["own/art/4", "own/art/2"]],
  // enumerations and ranges
  ["第二条第一項及び第三項", ["own/art/2/para/1", "own/art/2/para/3"]],
  ["第二条から第四条まで", ["own/art/2", "own/art/3 own/art/3_2 own/art/4"]],
  ["会社法第三十九条及び第五条", ["company/art/39", "company/art/5"]],
  ["会社法第三十九条（第二項を除く。）及び第五条", ["company/art/39", "ambiguous", "company/art/5"]],
  ["会社法第三十九条の規定及び第二条の規定", ["company/art/39", "own/art/2"]],
  // naming a law
  ["名前（平成十七年法律第八十六号）第一条", ["company/art/1"]],
  ["準用する民法第一条", ["civil/art/1"]],
  ["会社法第十六条若しくは附則第二十二条", ["company/art/16", "company/suppl/original/art/22"]],
  ["会社法附則第二条", ["company/suppl/original/art/2"]],
  ["附則第二条", ["own/suppl/original/art/2"]],
  // a law as a whole
  ["民法（明治二十九年法律第八十九号）及び会社法（平成十七年法律第八十六号。以下「会社法」という。）による", ["civil", "company"]],
  ["旧名（平成十七年法律第八十六号）その他", ["company"]],
  ["民法（明治二十九年法律第八十九号）附則第二条", ["civil/suppl/original/art/2"]],
  ["未知（昭和元年法律第一号）その他", []],
  ["「民法（明治二十九年法律第八十九号）」とあるのは", []],
  // must not be linked
  ["旧会社法第二条", ["unknownLaw"]],
  ["行政機関の保有する個人情報の保護に関する法律第二条", ["unknownLaw"]],
  ["未知（昭和元年法律第一号）第一条", ["unknownLaw"]],
  ["廃止前の会社法第二条", ["otherVersion"]],
  ["改正前の会社法に基づく民法施行令第二条", ["otherVersion"]],
  ["改正前の未知（昭和元年法律第一号）第一条", ["otherVersion"]],
  ["改正前の第二条", ["otherVersion"]],
  ["「第一条」とあるのは", ["quoted"]],
  ["同法第二条及び第三条", ["same", "same"]],
  ["同条第二項", ["same"]],
  ["会社法第一条又は第九条第一項において準用する民法第二条", ["company/art/1", "ambiguous", "civil/art/2"]],
  ["第九十九条", ["notFound"]],
  ["様式第一号及び平成十七年法律第八十六号", []],
  ["第二号施行日", []],
])("%s", (text, expected) => expect(refs(text)).toEqual(expected));

test("a reference to a whole law covers its name and number", () => {
  const found = (text: string) => new Resolver(LAW, (id) => `law/${id}`, index, nodes).resolve({ iri: "", scope: LAW, text })
    .map(({ text: words, start, kind, otherVersion }) => {
      expect(text.slice(start, start + words.length)).toBe(words);
      return [words, kind, otherVersion];
    });
  expect(found("及び民法（明治二十九年法律第八十九号）の")).toEqual([["民法（明治二十九年法律第八十九号）", "law", undefined]]);
  expect(found("会社法（平成十七年法律第八十六号。以下「法」という。）の")).toEqual([["会社法", "law", undefined]]);
  expect(found("旧名（平成十七年法律第八十六号）の")).toEqual([["平成十七年法律第八十六号", "law", undefined]]);
  expect(found("改正前の民法（明治二十九年法律第八十九号）の")).toEqual([["民法（明治二十九年法律第八十九号）", "law", true]]);
});

test("an alias works only after its definition, and not as the end of another word", () => {
  const define = "個人情報の保護に関する法律（以下「法」という。）";
  expect(refs([define, "法第二条"])).toEqual(["pi/art/2"]);
  expect(refs("法第二条")).toEqual(["unknownLaw"]);
  expect(refs([define, "新法第二条"])).toEqual(["unknownLaw"]);
  expect(refs(["改正前の会社法（以下「旧法」という。）", "旧法第二条"])).toEqual(["company/art/2"]);
});

test("an alias defined for one article does not reach others", () => {
  const resolver = new Resolver(LAW, (id) => `law/${id}`, index, nodes);
  const at = (article: string, text: string) => resolver.resolve({ iri: "", scope: LAW, article, para: "1", text });
  at("1", "会社法（以下この条において「法」という。）");
  expect(at("1", "法第二条")[0]!.targets).toEqual(["law/company/art/2"]);
  expect(at("2", "法第二条")[0]!.reason).toBe("unknownLaw");
});

test("a bare article 1 in an amending law's supplementary provision is not linked to the main provision", () => {
  const amending = { scope: `${LAW}/suppl/x`, suppl: "amending", article: "2", para: "1" } as const;
  expect(refs("第一条の規定", amending)).toEqual(["amendingLaw"]);
  expect(refs("前条及び附則第三条", amending)).toEqual(["own/suppl/x/art/1", "own/suppl/x/art/3"]);
});

test("marks references out of a supplementary provision as using the numbers of their day", () => {
  const resolver = new Resolver(LAW, (id) => `law/${id}`, index, nodes);
  const unit: Unit = { iri: "", scope: `${LAW}/suppl/original`, suppl: "original", article: "2", para: "1", text: "前条、第四条及び会社法第一条" };
  expect(resolver.resolve(unit).map((r) => r.dated ?? false)).toEqual([false, true, true]);
});

test("links references to another version to the same number of today, and marks them", () => {
  const resolver = new Resolver(LAW, (id) => `law/${id}`, index, nodes);
  const at = (text: string) => resolver.resolve({ iri: "", scope: LAW, article: "5", para: "1", text }).map((r) => [r.targets.join(" ") || r.reason, r.otherVersion ?? false, r.dated ?? false]);
  // The name of that day differs from today's; the number tells which law it is
  expect(at("改正する法律（昭和五十四年法律第五十六号）による改正前の商事法（平成十七年法律第八十六号。以下「昭和五十四年改正前の商事法」という。）第十四条第一項の規定による承認"))
    .toEqual([["law/company/art/14/para/1", true, true]]);
  expect(at("昭和五十四年改正前の商事法第三条及び第四条第二項")).toEqual([["law/company/art/3", true, true], ["law/company/art/4/para/2", true, true]]);
  // Known by its former name from now on
  expect(at("平成五年法律第二十七号による改正前の商事法（以下「平成五年改正前の商事法」という。）第十四条")).toEqual([["law/company/art/14", true, true]]);
  expect(at("改正後の会社法附則第三条")).toEqual([["law/company/suppl/original/art/3", true, true]]);
  expect(at("会社法第三条")).toEqual([["law/company/art/3", false, false]]);
});
