// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The text of an article as Markdown, to paste into notes and the like. Readings are left out, as
// they are when text is copied from the page.
import type { Block, Cell, Mark } from "../law/layout.ts";
import type { Part, TocEntry } from "./engine.ts";
import { tocLabel } from "./statute.ts";

/** A heading and what stands under it, up to the next one */
export interface Section {
  heading: string;
  /** 1 for the title of it all */
  level: number;
  parts: Part[];
  /** The article itself. The heading has its number and caption already. */
  root: string;
  /** Laws leave the first paragraph without a number, also where there is a second */
  hasFirstNumber: boolean;
  /** In an appendix the text is all of the layout again, without its shape */
  isAppendix: boolean;
}
export interface Source {
  sections: Section[];
  /** Said at the end, with its address */
  from: { name: string; url: string };
  figureUrl(name: string): string;
}

const escape = (text: string) => text.replace(/[\\`*_<>[\]|]/g, "\\$&").replace(/^(\s*)([#+-]|\d+[.)])(?=\s)/gm, "$1\\$2");

export function markdownOf({ sections, from, figureUrl }: Source): string {
  const figure = (name: string) => (name ? `![図](${encodeURI(figureUrl(name))})` : "（図のデータなし）");

  /** One line, for text and for the cells of tables */
  const inline = (text: string, marks: Mark[] = []): string => {
    let out = "";
    let at = 0;
    for (const m of [...marks].sort((a, b) => a.at - b.at)) {
      if (m.at < at || (!m.blocks && !m.tag)) continue;
      out += escape(text.slice(at, m.at));
      const inside = text.slice(m.at, m.at + m.length);
      out += m.blocks ? m.blocks.map(flat).join(" ") : `<${m.tag}>${escape(inside)}</${m.tag}>`;
      at = m.at + m.length;
    }
    return (out + escape(text.slice(at))).replace(/\s*\n\s*/g, "<br>");
  };
  const flat = (b: Block): string => {
    if ("fig" in b) return figure(b.fig);
    if ("rows" in b) return b.rows.map((row) => row.map(cellText).join("　")).join("<br>");
    const text = [b.title && escape(b.title), inline(b.line, b.marks)].filter(Boolean).join("　");
    return b.strong && text ? `**${text}**` : text;
  };
  const cellText = (c: Cell) => (typeof c === "string" ? inline(c) : c.blocks.map(flat).join("<br>"));

  /** Markdown has no joined cells: the text goes into the first, and the others stay empty */
  const table = (rows: Cell[][]): string => {
    const grid: string[][] = rows.map(() => []);
    rows.forEach((row, y) => {
      let x = 0;
      for (const c of row) {
        while (grid[y]![x] !== undefined) x++;
        const { cols = 1, rows: down = 1 } = typeof c === "string" ? {} : c;
        for (let i = 0; i < down && y + i < grid.length; i++) for (let j = 0; j < cols; j++) grid[y + i]![x + j] = i + j ? "" : cellText(c);
        x += cols;
      }
    });
    const width = Math.max(...grid.map((row) => row.length));
    const lines = grid.map((row) => `| ${Array.from({ length: width }, (_, x) => row[x] ?? "").join(" | ")} |`);
    return [lines[0], `|${" --- |".repeat(width)}`, ...lines.slice(1)].join("\n");
  };

  const out: string[] = [];
  let wasItem = false;
  const add = (text: string, isItem = false) => {
    // Items stand together as one list
    if (isItem && wasItem) out[out.length - 1] += `\n${text}`;
    else out.push(text);
    wasItem = isItem;
  };
  for (const { heading, level: rank, parts, root, hasFirstNumber, isAppendix } of sections) {
    add(`${"#".repeat(Math.min(6, rank))} ${escape(heading)}`);
    for (const p of parts) {
      const isRoot = p.iri === root;
      const level = p.depth - 2;
      const isItem = !isRoot && level >= 0;
      const indent = "  ".repeat(Math.max(0, level));
      if (!isRoot && p.caption) add(`**${inline(p.caption, p.captionMarks)}**`);
      const number = isRoot ? undefined : p.title || (hasFirstNumber && /\/para\/1$/.test(p.iri) ? "１" : undefined);
      // One that belongs to a 附則 stands among its paragraphs
      const text = (isAppendix || /\/SupplProvisionAppdx\w*\/[^/]+$/.test(p.iri)) && p.layout ? "" : inline(p.text ?? "", p.marks);
      const line = [number && escape(number), text].filter(Boolean).join("　");
      if (line) add(isItem ? `${indent}- ${line}` : line, isItem);
      for (const b of p.layout ?? []) {
        if ("rows" in b) add(table(b.rows));
        else if ("line" in b && b.depth) add(`${"  ".repeat(b.depth - 1)}- ${flat(b)}`, true);
        else add(flat(b));
      }
    }
  }
  add(`出典：[${escape(from.name)}](${from.url})`);
  return `${out.filter(Boolean).join("\n\n")}\n`;
}

/** The parts of a whole law or chapter under the headings of its table of contents */
export function sectionsOf(title: string, parts: Part[], toc: TocEntry[]): Section[] {
  const entries = new Map(toc.map((e) => [e.iri, e]));
  const top: Section = { heading: title, level: 1, parts: [], root: "", hasFirstNumber: false, isAppendix: false };
  const sections = [top];
  const levels = new Map<string, number>();
  for (const [i, p] of parts.entries()) {
    const entry = entries.get(p.iri);
    // What was asked for has the title already
    if (i === 0) levels.set(p.iri, 1);
    else if (entry) {
      const level = (levels.get(entry.parent) ?? 1) + 1;
      levels.set(p.iri, level);
      sections.push({ heading: tocLabel(entry) + (entry.caption ?? ""), level, parts: [p], root: p.iri, hasFirstNumber: false, isAppendix: entry.type === "Appendix" });
    } else {
      const section = sections.at(-1)!;
      // The depth counts from the law, and the numbers of paragraphs from the article
      section.parts.push({ ...p, depth: (p.iri.split("/").length - section.root.split("/").length) / 2 });
      if (/\/para\/2$/.test(p.iri)) section.hasFirstNumber = true;
    }
  }
  return sections;
}
