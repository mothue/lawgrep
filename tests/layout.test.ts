// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { DOMParser } from "@xmldom/xmldom";
import { expect, test } from "bun:test";
import { blocksOf, isDots, isReading, type Mark, textOf } from "../src/law/layout.ts";
import type { InlineRef } from "../src/web/engine.ts";
import { segmentsOf, withMarks } from "../src/web/statute.ts";

const parse = (xml: string) => new DOMParser().parseFromString(xml, "text/xml").documentElement!;
const blocks = (xml: string) => blocksOf(parse(xml));

test("keeps the shape of figures, tables and lists (Act on National Flag and Anthem, appendix 1)", () => {
  expect(blocks(`<TableStruct><TableStructTitle>日章旗の制式</TableStructTitle><Table><TableRow>
    <TableColumn BorderTop="none" BorderLeft="none"><FigStruct><Fig src="./pict/H11HO127-001.jpg"/></FigStruct></TableColumn>
    <TableColumn colspan="2"><Item Num="1"><ItemTitle>一</ItemTitle><ItemSentence><Sentence>寸法の割合</Sentence></ItemSentence>
      <List><ListSentence><Column><Sentence>縦</Sentence></Column><Column><Sentence>横の三分の二</Sentence></Column></ListSentence></List>
      <List><ListSentence><Sentence>日章</Sentence></ListSentence><Sublist1><Sublist1Sentence><Sentence>直径</Sentence></Sublist1Sentence></Sublist1></List></Item></TableColumn>
    <TableColumn><Sentence>単純</Sentence></TableColumn><TableColumn/>
  </TableRow></Table></TableStruct>`)).toEqual([
    { line: "日章旗の制式", strong: true },
    { rows: [[
      { blocks: [{ fig: "H11HO127-001.jpg" }], open: "tl" },
      { blocks: [{ line: "寸法の割合", title: "一" }, { line: "縦　横の三分の二", depth: 1 }, { line: "日章", depth: 1 }, { line: "直径", depth: 2 }], cols: 2 },
      "単純",
      "",
    ]] },
  ]);
});

test("keeps figures and superscripts in a sentence by position, leaving the text as it is", () => {
  const marks: Mark[] = [];
  const el = parse(`<Sentence>面積は十ｍ<Sup>２</Sup>で、<QuoteStruct><Fig src="./pict/a.jpg"/></QuoteStruct>による。</Sentence>`);
  expect(textOf(el, marks)).toBe("面積は十ｍ２で、による。");
  expect(textOf(el)).toBe("面積は十ｍ２で、による。");
  expect(marks).toEqual([{ at: 5, length: 1, tag: "sup" }, { at: 8, length: 0, blocks: [{ fig: "a.jpg" }] }]);
});

test("a sentence with nothing but a figure becomes the figure", () => {
  expect(blocks(`<TableColumn><Sentence><QuoteStruct><Fig src="./pict/a.jpg"/></QuoteStruct></Sentence></TableColumn>`)).toEqual([{ fig: "a.jpg" }]);
});

test("cuts a sentence at its marks, but not inside a reference", () => {
  const ref = { start: 2, length: 3, targets: ["x"] };
  const text = "まず第一条の２と表。";
  const show = (marks: Mark[]) => withMarks(segmentsOf(text, [ref]), marks).map((s) => (s.blocks ? "▣" : s.tag ? `^${s.text}` : s.ref ? `[${s.text}]` : s.text));
  expect(show([])).toEqual(["まず", "[第一条]", "の２と表。"]);
  expect(show([{ at: 6, length: 1, tag: "sup" }])).toEqual(["まず", "[第一条]", "の", "^２", "と表。"]);
  expect(show([{ at: 0, length: 0, blocks: [] }, { at: 3, length: 0, blocks: [] }, { at: 10, length: 0, blocks: [] }])).toEqual(["▣", "まず", "[第一条]", "▣", "の２と表。", "▣"]);
  expect(show([{ at: 7, length: 2, blocks: [] }])).toEqual(["まず", "[第一条]", "の２", "▣", "。"]);
  expect(show([{ at: 1, length: 6, blocks: [] }])).toEqual(["ま", "▣", "と表。"]);
});

test("keeps ruby apart from the text, also inside references", () => {
  const marks: Mark[] = [];
  const el = parse(`<Sentence>この<Ruby>瑕<Rt>か</Rt>疵<Rt>し</Rt></Ruby>と<Ruby>はく<Rt>ヽヽ</Rt></Ruby>離</Sentence>`);
  expect(textOf(el, marks)).toBe("この瑕疵とはく離");
  expect(textOf(el)).toBe("この瑕疵とはく離");
  expect(marks).toEqual([{ at: 2, length: 1, ruby: "か" }, { at: 3, length: 1, ruby: "し" }, { at: 5, length: 2, ruby: "ヽヽ" }]);
  const cut = (refs: InlineRef[]) => withMarks(segmentsOf("この瑕疵とはく離", refs), marks).map(({ text, ruby, marks }) => [text, ruby ?? marks]);
  expect(cut([])).toEqual([["この", undefined], ["瑕", "か"], ["疵", "し"], ["と", undefined], ["はく", "ヽヽ"], ["離", undefined]]);
  expect(cut([{ start: 2, length: 3, targets: ["x"] }])).toEqual([
    ["この", undefined], ["瑕疵と", [{ at: 0, length: 1, ruby: "か" }, { at: 1, length: 1, ruby: "し" }]], ["はく", "ヽヽ"], ["離", undefined],
  ]);
});

test("tells readings from emphasis dots and notes in digits", () => {
  expect(["けん", "タン", "ヽ", "三・七", "―"].map(isReading)).toEqual([true, true, false, false, false]);
  expect(["ヽヽ", "・", "三・七"].map(isDots)).toEqual([true, true, false]);
});
