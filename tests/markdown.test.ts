// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { BASE } from "../src/law/vocab.ts";
import type { Part } from "../src/web/engine.ts";
import { markdownOf, type Section, sectionsOf } from "../src/web/markdown.ts";

const part = (path: string, depth: number, rest: Partial<Part>): Part => ({ iri: `law/x/art/1${path}`, depth, refs: [], ...rest });
const source = { from: { name: "民法", url: "https://example.com/" }, figureUrl: (n: string) => `https://example.com/${n}` };
const write = (parts: Part[], rest: Partial<Section> = {}) =>
  markdownOf({ sections: [{ heading: "民法 第1条", level: 1, parts, root: "law/x/art/1", hasFirstNumber: false, isAppendix: false, ...rest }], ...source });

test("writes paragraphs with their numbers, and items as a list", () => {
  expect(write([
    part("", 0, { title: "第一条", caption: "（基本原則）" }),
    part("/para/1", 1, { text: "次に掲げるもの" }), part("/para/1/item/1", 2, { title: "一", text: "公共" }), part("/para/1/item/1/sub/1", 3, { title: "イ", text: "福祉" }), part("/para/1/item/2", 2, { title: "二", text: "信義" }),
    part("/para/2", 1, { title: "２", text: "権利の濫用" }),
  ], { hasFirstNumber: true })).toBe("# 民法 第1条\n\n１　次に掲げるもの\n\n- 一　公共\n  - イ　福祉\n- 二　信義\n\n２　権利の濫用\n\n出典：[民法](https://example.com/)\n");
});

test("keeps raised characters and figures, leaves out readings, and escapes what Markdown would read", () => {
  const text = write([part("/para/1", 1, { text: "10m3と*印と図", marks: [{ at: 3, length: 1, tag: "sup" }, { at: 5, length: 1, ruby: "ほし" }, { at: 8, length: 1, blocks: [{ fig: "a b.jpg" }] }] })]);
  expect(text).toContain("10m<sup>3</sup>と\\*印と![図](https://example.com/a%20b.jpg)");
  expect(text).not.toContain("ほし");
});

test("writes tables, with the text of joined cells in the first", () => {
  const rows = [[{ blocks: [{ line: "区分" }], rows: 2 }, { blocks: [{ line: "額" }], cols: 2 }], ["甲|乙", "丙"], ["一", "二", { blocks: [{ line: "三" }, { line: "四" }] }]];
  // The table of a 附則 has its text a second time, without the shape
  expect(write([part("/SupplProvisionAppdxTable/1", 1, { title: "附則別表", text: "区分\t額", layout: [{ rows: [["区分", "額"]] }] })])).toContain("附則別表\n\n| 区分 | 額 |\n");
  expect(write([part("/para/1", 1, { layout: [{ rows }] })])).toContain("| 区分 | 額 |  |\n| --- | --- | --- |\n|  | 甲\\|乙 | 丙 |\n| 一 | 二 | 三<br>四 |");
});

test("writes a whole law under the headings of its contents", () => {
  const law = `${BASE}law/x`;
  const at = (path: string, rest: Partial<Part> = {}): Part => ({ iri: law + path, depth: 9, refs: [], ...rest });
  const toc = [
    { iri: `${law}/chapter/1`, parent: law, type: "Chapter", title: "第一章　総則" },
    { iri: `${law}/art/1`, parent: `${law}/chapter/1`, type: "Article", title: "第一条", caption: "（目的）" },
    { iri: `${law}/suppl/original`, parent: law, type: "SupplProvision", title: "附則" },
  ];
  const parts = [
    at(""), at("/chapter/1", { title: "第一章　総則" }), at("/art/1", { title: "第一条", caption: "（目的）" }), at("/art/1/para/1", { text: "目的とする。" }), at("/art/1/para/1/item/1", { title: "一", text: "公共" }),
    at("/suppl/original", { title: "附則" }), at("/suppl/original/para/1", { text: "施行する。" }), at("/suppl/original/para/2", { title: "２", text: "廃止する。" }),
  ];
  expect(markdownOf({ sections: sectionsOf("民法", parts, toc), ...source })).toBe(
    "# 民法\n\n## 第一章　総則\n\n### 第1条（目的）\n\n目的とする。\n\n- 一　公共\n\n## 附則\n\n１　施行する。\n\n２　廃止する。\n\n出典：[民法](https://example.com/)\n");
});
