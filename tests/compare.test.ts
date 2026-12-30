// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { DOMParser } from "@xmldom/xmldom";
import { expect, test } from "bun:test";
import { compare, linesOfRow, piecesOf, rowsOf, unitsOf } from "../src/law/compare.ts";
import { convertLaw } from "../src/law/convert.ts";
import { LawIndex } from "../src/law/refs.ts";

const parse = (xml: string) => new DOMParser().parseFromString(xml, "text/xml").documentElement!;
const article = (num: string, title: string, text: string) =>
  `<Article Num="${num}"><ArticleTitle>${title}</ArticleTitle><Paragraph Num="1"><ParagraphNum/><ParagraphSentence><Sentence>${text}</Sentence></ParagraphSentence></Paragraph></Article>`;
const law = (main: string, rest = "") => parse(`<law_data_response><law_info><law_id>1</law_id></law_info><LawBody><MainProvision><Chapter Num="1">${main}</Chapter></MainProvision>${rest}</LawBody></law_data_response>`);

test("lists added, removed and changed articles in the order of the text", () => {
  const before = law(article("1", "第一条", "同じ文。") + article("2", "第二条", "消える文。") + article("3", "第三条", "氏名を自書し、これに印を押さなければならない。"));
  const after = law(
    article("1", "第一条", "同じ文。") + article("3", "第三条", "氏名を自書しなければならない。") + article("3_2", "第三条の二", "新しい文。"),
    `<SupplProvision AmendLawNum="令和八年法律第一号"><SupplProvisionLabel>附則</SupplProvisionLabel><Paragraph Num="1"><ParagraphNum/><ParagraphSentence><Sentence>公布の日から施行する。</Sentence></ParagraphSentence></Paragraph></SupplProvision>`,
  );
  expect(compare(before, after).map((c) => [c.kind, c.title])).toEqual([["removed", "第2条"], ["changed", "第3条"], ["added", "第3条の2"], ["added", "附則（令和八年法律第一号）"]]);
  expect(compare(before, after)[1]!.rows).toEqual([{ pieces: [{ op: "=", text: "氏名を自書し" }, { op: "-", text: "、これに印を押さ" }, { op: "=", text: "なければならない。" }] }]);
  expect(compare(after, after)).toEqual([]);
});

test("only counts lines that did not change", () => {
  expect(rowsOf(["あ", "い", "一　古い定め", "う"], ["あ", "い", "一　新しい定め", "う"])).toEqual([
    { skipped: 2 },
    { pieces: [{ op: "=", text: "一　" }, { op: "-", text: "古" }, { op: "+", text: "新し" }, { op: "=", text: "い定め" }] },
    { skipped: 1 },
  ]);
});

test("keeps unlike sentences apart as old and new, without losing characters of either", () => {
  expect(piecesOf("前項の規定", "施行期日を定める")).toEqual([{ op: "-", text: "前項の規定" }, { op: "+", text: "施行期日を定める" }]);
  const [a, b] = ["二　公布の日から起算して三月を経過した日", "三　公布の日から起算して六月を超えない範囲内の日"];
  const pieces = piecesOf(a, b);
  expect(pieces.filter((p) => p.op !== "+").map((p) => p.text).join("")).toBe(a);
  expect(pieces.filter((p) => p.op !== "-").map((p) => p.text).join("")).toBe(b);
});

test("gives articles the same URIs as the converted data", async () => {
  const fixtures = `${import.meta.dir}/fixtures`;
  const index = new LawIndex(await Bun.file(`${fixtures}/law-index.json`).json());
  for (const id of ["415AC0000000057", "415CO0000000507", "428M60020000003"]) {
    const xml = await Bun.file(`${fixtures}/${id}.xml`).text();
    const known = new Set(convertLaw(xml, index).map((q) => q.subject.value));
    const units = unitsOf(parse(xml));
    expect(units.length).toBeGreaterThan(10);
    expect(units.filter((u) => !known.has(u.iri))).toEqual([]);
  }
});

test("splits a change into an old and a new line, like git", () => {
  const [before, after] = [["一　署名し、印を押すこと。", "二　封印すること。"], ["一　署名すること。", "二　封印すること。", "三　届け出ること。"]];
  const lines = linesOfRow(piecesOf(before.join("\n"), after.join("\n")));
  const text = (op: string) => lines.filter((l) => l.op === op).map((l) => l.pieces.map((p) => p.text).join(""));
  expect(lines.map((l) => l.op).join("")).toBe("--+++");
  expect(text("-")).toEqual(before);
  expect(text("+")).toEqual(after);
  expect(linesOfRow([{ op: "+", text: "新しい\n二行" }])).toEqual([{ op: "+", pieces: [{ op: "+", text: "新しい" }] }, { op: "+", pieces: [{ op: "+", text: "二行" }] }]);
});
