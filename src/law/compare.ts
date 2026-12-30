// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// What an amendment changed: compares two versions of a law, article by article
import type { Element } from "@xmldom/xmldom";
import { label } from "./label.ts";
import { textOf } from "./layout.ts";
import { BASE, encodeIri } from "./vocab.ts";

export type Op = "=" | "+" | "-";
export interface Piece {
  op: Op;
  text: string;
}
/** A changed stretch, or how many lines without a change were left out */
export type Row = { pieces: Piece[] } | { skipped: number };
export interface Change {
  iri: string;
  title: string;
  kind: "added" | "removed" | "changed";
  rows: Row[];
}
interface Unit {
  iri: string;
  title: string;
  lines: string[];
}

const children = (el: Element): Element[] => Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1);
const child = (el: Element, tag: string) => children(el).find((c) => c.tagName === tag);
const NUMBERED = /^(Paragraph|Item|Subitem\d+)$/;

function linesOf(el: Element): string[] {
  const out: string[] = [];
  let first = "";
  for (const c of children(el)) {
    const tag = c.tagName;
    if (tag === "ArticleTitle" || tag === "SupplProvisionLabel") continue;
    if (tag === "ParagraphNum" || tag === `${el.tagName}Title`) first = textOf(c);
    else if (tag === `${el.tagName}Sentence`) {
      out.push([first, textOf(c)].filter(Boolean).join("　"));
      first = "";
    } else if (NUMBERED.test(tag) || tag === "Article") {
      // Articles of a 附則 are told apart by their numbers
      if (tag === "Article") out.push(textOf(child(c, "ArticleTitle") ?? c));
      out.push(...linesOf(c));
    } else out.push(...textOf(c).split("\n"));
  }
  if (first) out.unshift(first);
  return out.filter((l) => l.trim());
}

/** Articles, 附則 and appendices, with the IRIs that the conversion gives them */
export function unitsOf(root: Element): Unit[] {
  const law = `${BASE}law/${root.getElementsByTagName("law_id")[0]?.textContent?.trim()}`;
  const units = new Map<string, Unit>();
  const add = (path: string, el: Element, title?: string) => {
    let iri = path;
    for (let n = 2; units.has(iri); n++) iri = `${path}~${n}`;
    units.set(iri, { iri, title: title || label(iri, () => "").trim(), lines: linesOf(el) });
  };
  const walk = (el: Element, scope: string) => {
    const seen = new Map<string, number>();
    for (const c of children(el)) {
      const tag = c.tagName;
      if (tag === "Article") add(`${scope}/art/${(c.getAttribute("Num") || "1").replaceAll(":", "-")}`, c);
      else if (tag === "SupplProvision") {
        const amend = c.getAttribute("AmendLawNum");
        const suppl = `${law}/suppl/${encodeIri(amend || "original")}`;
        if (!amend && child(c, "Article")) walk(c, suppl);
        else add(suppl, c);
      } else if (/^(SupplProvision)?Appdx|^(Preamble|EnactStatement)$/.test(tag)) {
        const n = (seen.get(tag) ?? 0) + 1;
        seen.set(tag, n);
        const title = child(c, `${tag}Title`);
        add(`${scope}/${tag}/${n}`, c, title && textOf(title));
      } else if (/^(MainProvision|Part|Chapter|Section|Subsection|Division)$/.test(tag)) walk(c, scope);
      // A short law without articles
      else if (tag === "Paragraph") add(`${scope}/para/${c.getAttribute("Num") || "1"}`, c);
    }
  };
  const body = root.getElementsByTagName("LawBody")[0];
  if (body) walk(body, law);
  return [...units.values()];
}

/** Beyond this, finding the shortest difference takes too long; then all of it counts as changed */
const MAX_CELLS = 9_000_000;

/** Runs of what both have, and what only one has */
export function diff<T>(a: T[], b: T[]): { op: Op; items: T[] }[] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const [x, y] = [a.slice(head, a.length - tail), b.slice(head, b.length - tail)];
  const out: { op: Op; items: T[] }[] = [];
  const add = (op: Op, ...items: T[]) => {
    if (!items.length) return;
    if (out.at(-1)?.op === op) out.at(-1)!.items.push(...items);
    else out.push({ op, items });
  };
  for (const item of a.slice(0, head)) add("=", item);
  const width = y.length + 1;
  if (x.length * y.length > MAX_CELLS || x.length > 60_000 || y.length > 60_000) {
    for (const item of x) add("-", item);
    for (const item of y) add("+", item);
  } else {
    // Longest common part of x from i on and y from j on
    const common = new Uint16Array((x.length + 1) * width);
    for (let i = x.length - 1; i >= 0; i--)
      for (let j = y.length - 1; j >= 0; j--)
        common[i * width + j] = x[i] === y[j] ? common[(i + 1) * width + j + 1]! + 1 : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!);
    let [i, j] = [0, 0];
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        add("=", x[i]!);
        i++;
        j++;
      } else if (j >= y.length || (i < x.length && common[(i + 1) * width + j]! >= common[i * width + j + 1]!)) add("-", x[i++]!);
      else add("+", y[j++]!);
    }
  }
  for (const item of a.slice(a.length - tail)) add("=", item);
  return out;
}

/** The words that changed between two texts. Single characters that happen to agree do not count. */
export function piecesOf(before: string, after: string): Piece[] {
  if (!before || !after) return [{ op: before ? "-" : "+", text: before || after }];
  const runs = diff([...before], [...after]);
  const same = runs.filter((r) => r.op === "=").reduce((n, r) => n + r.items.length, 0);
  if (same < 0.4 * Math.min(before.length, after.length)) return [{ op: "-", text: before }, { op: "+", text: after }];
  const out: Piece[] = [];
  let [gone, come] = ["", ""];
  const flush = () => {
    if (gone) out.push({ op: "-", text: gone });
    if (come) out.push({ op: "+", text: come });
    gone = come = "";
  };
  runs.forEach(({ op, items }, i) => {
    const text = items.join("");
    if (op === "-") gone += text;
    else if (op === "+") come += text;
    else if (items.length <= 2 && i > 0 && i < runs.length - 1 && !text.includes("\n")) {
      gone += text;
      come += text;
    } else {
      flush();
      out.push({ op, text });
    }
  });
  flush();
  return out;
}

export function rowsOf(before: string[], after: string[]): Row[] {
  const rows: Row[] = [];
  let [gone, come]: [string[], string[]] = [[], []];
  const flush = () => {
    if (gone.length || come.length) rows.push({ pieces: piecesOf(gone.join("\n"), come.join("\n")) });
    [gone, come] = [[], []];
  };
  for (const { op, items } of diff(before, after)) {
    if (op === "-") gone.push(...items);
    else if (op === "+") come.push(...items);
    else {
      flush();
      rows.push({ skipped: items.length });
    }
  }
  flush();
  return rows;
}

export interface DiffLine {
  op: "-" | "+";
  /** What only this side has, and what both have */
  pieces: Piece[];
}
/** As git shows it: the lines before, then the lines after */
export function linesOfRow(pieces: Piece[]): DiffLine[] {
  const side = (op: "-" | "+") => {
    const lines: Piece[][] = [[]];
    for (const p of pieces) {
      if (p.op !== "=" && p.op !== op) continue;
      p.text.split("\n").forEach((text, i) => {
        if (i > 0) lines.push([]);
        if (text) lines.at(-1)!.push({ op: p.op, text });
      });
    }
    return lines.filter((l) => l.length > 0).map((l) => ({ op, pieces: l }));
  };
  return [...side("-"), ...side("+")];
}

export function compare(before: Element, after: Element): Change[] {
  const [old, now] = [unitsOf(before), unitsOf(after)];
  const byIri = new Map(old.map((u) => [u.iri, u]));
  const held = new Set(now.map((u) => u.iri));
  // What is gone goes after the unit it stood behind
  const gone = new Map<string, Change[]>();
  let last = "";
  for (const u of old) {
    if (held.has(u.iri)) last = u.iri;
    else gone.set(last, [...(gone.get(last) ?? []), { iri: u.iri, title: u.title, kind: "removed", rows: rowsOf(u.lines, []) }]);
  }
  const out = gone.get("") ?? [];
  for (const u of now) {
    const from = byIri.get(u.iri);
    if (!from) out.push({ iri: u.iri, title: u.title, kind: "added", rows: rowsOf([], u.lines) });
    else if (from.lines.join("\n") !== u.lines.join("\n")) out.push({ iri: u.iri, title: u.title, kind: "changed", rows: rowsOf(from.lines, u.lines) });
    out.push(...(gone.get(u.iri) ?? []));
  }
  return out;
}
