// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The shape of what is not plain text: tables, lists, figures, ruby, and raised or lowered characters.
// The texts themselves stay plain, for searches and queries; this is only for showing them.
import type { Element, Node } from "@xmldom/xmldom";

export interface Line {
  line: string;
  marks?: Mark[];
  /** Number or name in front of the line, such as 一 */
  title?: string;
  depth?: number;
  strong?: true;
}
export type Block = Line | { rows: Cell[][] } | { fig: string };
/** A cell with one plain line is only that line */
export type Cell = string | {
  blocks: Block[];
  cols?: number;
  rows?: number;
  head?: true;
  /** Sides without a line: t, b, l, r */
  open?: string;
}
/** Something about `length` characters of a text from `at` on. Blocks stand in place of them. */
export interface Mark {
  at: number;
  length: number;
  tag?: "sup" | "sub";
  /** What stands beside the characters: a reading, or dots that emphasise them */
  ruby?: string;
  blocks?: Block[];
}

/** ヽ or ・ for every character */
export const isDots = (ruby: string) => /^[ヽ・]+$/.test(ruby);
export const isReading = (ruby: string) => /^[ぁ-んァ-ヴー]+$/.test(ruby);

const children = (el: Element): Element[] => Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1);
const BLOCK = /^(Fig|FigStruct|Table|TableStruct|List|Style|StyleStruct)$/;

/**
 * Text of an element, without ruby readings. Columns are joined by U+3000, table cells by tabs, rows by newlines.
 * With `marks`, also collects what the text alone does not tell.
 */
export function textOf(node: Node, marks?: Mark[]): string {
  if (node.nodeType === 3 || node.nodeType === 4) {
    const s = node.nodeValue ?? "";
    return s.trim() === "" && s.includes("\n") ? "" : s; // indentation
  }
  if (node.nodeType !== 1) return "";
  const el = node as Element;
  if (el.tagName === "Rt") return "";
  const isBlock = !!marks && BLOCK.test(el.tagName);
  const kids = children(el).map((c) => c.tagName);
  const isRow = kids.includes("TableColumn") || kids.includes("TableHeaderColumn");
  const separator = isRow
    ? "\t"
    : kids.includes("Column")
      ? "　"
      : /^(Table|TableStruct|List|Appdx.*|SupplProvisionAppdx.*|Preamble)$/.test(el.tagName)
        ? "\n"
        : "";
  let text = "";
  let isFirst = true;
  /** Where the characters of the next ruby start */
  let base = 0;
  for (const n of Array.from(el.childNodes)) {
    if (isRow && n.nodeType !== 1) continue;
    const own: Mark[] | undefined = marks && !isBlock ? [] : undefined;
    const part = textOf(n, own);
    if (part || isRow) {
      if (!isFirst) text += separator;
      isFirst = false;
    }
    for (const m of own ?? []) marks!.push({ ...m, at: m.at + text.length });
    text += part;
    if (n.nodeType === 1 && (n as Element).tagName === "Rt") {
      const ruby = n.textContent?.trim();
      if (marks && ruby && text.length > base) marks.push({ at: base, length: text.length - base, ruby });
      base = text.length;
    }
  }
  if (isBlock) marks.push({ at: 0, length: text.length, blocks: blocksOf(el) });
  else if (marks && text && (el.tagName === "Sup" || el.tagName === "Sub")) marks.push({ at: 0, length: text.length, tag: el.tagName === "Sup" ? "sup" : "sub" });
  return text;
}

const NUMBERED = /^(Article|Paragraph|Item|Subitem\d+)$/;
const ITEM = /^(Item|Subitem\d+|Sublist\d+)$/;
/** Items below a paragraph, a list below its item, and so on */
const isDeeper = (outer: string, inner: string) => (ITEM.test(inner) && (ITEM.test(outer) || outer === "Paragraph" || outer === "List")) || (inner === "List" && ITEM.test(outer));
const LINE = /^(Column|ArithFormula|\w*Sentence)$/;
const HEADING = /(Title|Num|Label|Caption)$/;

export function blocksOf(el: Element, depth = 0): Block[] {
  const tag = el.tagName;
  if (tag === "Fig") return [{ fig: (el.getAttribute("src") ?? "").replace(/^\.\/pict\//, "") }];
  if (tag === "Table") return [{ rows: children(el).map((row) => children(row).map(cellOf)) }];
  const indent = depth ? { depth } : {};
  if (LINE.test(tag) || HEADING.test(tag)) {
    const marks: Mark[] = [];
    const line = textOf(el, marks);
    // A sentence with nothing but a figure is the figure
    if (marks.length === 1 && marks[0]!.blocks && marks[0]!.length === line.length) return marks[0]!.blocks;
    return line || marks.length ? [{ line, ...(marks.length && { marks }), ...indent, ...(HEADING.test(tag) && { strong: true as const }) }] : [];
  }
  const out: Block[] = [];
  let title = "";
  const add = (blocks: Block[]) => {
    const [first] = blocks;
    if (title && first && "line" in first) first.title = title;
    else if (title) out.push({ line: "", title, ...indent });
    title = "";
    out.push(...blocks);
  };
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === 3 && n.nodeValue?.trim()) add([{ line: n.nodeValue.trim(), ...indent }]);
    if (n.nodeType !== 1) continue;
    const c = n as Element;
    if (NUMBERED.test(tag) && /(Title|Num)$/.test(c.tagName)) title = textOf(c);
    else add(blocksOf(c, isDeeper(tag, c.tagName) ? depth + 1 : depth));
  }
  if (title) add([]);
  return out;
}

const SIDES = { t: "BorderTop", b: "BorderBottom", l: "BorderLeft", r: "BorderRight" };

function cellOf(el: Element): Cell {
  const blocks = blocksOf(el);
  const span = (name: string) => Math.min(1000, Number(el.getAttribute(name)) || 1);
  const [cols, rows] = [span("colspan"), span("rowspan")];
  const open = Object.entries(SIDES).filter(([, name]) => el.getAttribute(name) === "none").map(([side]) => side).join("");
  const more = { ...(cols > 1 && { cols }), ...(rows > 1 && { rows }), ...(el.tagName === "TableHeaderColumn" && { head: true as const }), ...(open && { open }) };
  if (!Object.keys(more).length) {
    if (!blocks.length) return "";
    const [first] = blocks;
    if (blocks.length === 1 && Object.keys(first!).join() === "line") return (first as Line).line;
  }
  return { blocks, ...more };
}
