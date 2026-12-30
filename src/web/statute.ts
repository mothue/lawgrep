// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Pure helpers that arrange laws for the screen. No React, so that they are easy to test.
import type { Mark } from "../law/layout.ts";
import type { InlineRef, TocEntry } from "./engine.ts";
import { articleOf, label, lawIdOf } from "../law/label.ts";

export interface Segment {
  text: string;
  /** Inside （…）, brackets included */
  isAside: boolean;
  ref?: InlineRef;
}

/** Cuts a text at its references and at the brackets around asides */
export function segmentsOf(text: string, refs: InlineRef[]): Segment[] {
  const out: Segment[] = [];
  const add = (s: Segment) => {
    const last = out.at(-1);
    if (last && !last.ref && !s.ref && last.isAside === s.isAside) last.text += s.text;
    else if (s.text) out.push(s);
  };
  const starts = new Map(refs.map((r) => [r.start, r]));
  let depth = 0;
  for (let i = 0; i < text.length; ) {
    const ref = starts.get(i);
    const piece = ref?.length ? text.slice(i, i + ref.length) : text[i]!;
    const opened = piece.split("（").length - 1;
    const closed = piece.split("）").length - 1;
    add({ text: piece, isAside: depth > 0 || (!ref && opened > 0), ref: ref?.length ? ref : undefined });
    depth = Math.max(0, depth + opened - closed);
    i += piece.length;
  }
  return out;
}

export type RichSegment = Segment & Pick<Mark, "tag" | "ruby" | "blocks"> & {
  /** Marks inside a reference, counted from its start */
  marks?: Mark[];
};

/** Cuts further at the marks. A reference stays whole: it keeps its marks, and blocks inside it follow it. */
export function withMarks(segments: Segment[], marks: Mark[]): RichSegment[] {
  if (!marks.length) return segments;
  const left = [...marks].sort((a, b) => a.at - b.at);
  const out: RichSegment[] = [];
  let at = 0;
  /** Up to here the text gave way to blocks */
  let hidden = 0;
  const takeBlocks = (m: Mark) => {
    out.push({ text: "", isAside: false, blocks: m.blocks });
    hidden = Math.max(hidden, m.at + m.length);
  };
  for (const s of segments) {
    const end = at + s.text.length;
    while (at < end) {
      if (at < hidden) {
        at = Math.min(hidden, end);
        continue;
      }
      if (left[0]?.at === at && (left[0].blocks || !s.ref)) {
        const m = left.shift()!;
        if (m.blocks) takeBlocks(m);
        else {
          const to = Math.min(end, at + m.length);
          out.push({ ...s, text: s.text.slice(at - end, to - end || undefined), ...(m.tag && { tag: m.tag }), ...(m.ruby && { ruby: m.ruby }) });
          at = to;
        }
        continue;
      }
      const to = s.ref ? end : Math.min(end, left[0]?.at ?? end);
      const piece: RichSegment = { ...s, text: s.text.slice(at - end, to - end || undefined) };
      const from = at;
      out.push(piece);
      at = to;
      while (left[0] && left[0].at < at) {
        const m = left.shift()!;
        if (m.blocks) takeBlocks(m);
        else if (piece.ref) (piece.marks ??= []).push({ ...m, at: m.at - from });
      }
    }
  }
  for (const m of left) if (m.blocks) takeBlocks(m);
  return out;
}

export interface TocNode extends TocEntry {
  children: TocNode[];
}

export function treeOf(entries: TocEntry[]): TocNode[] {
  const nodes = new Map(entries.map((e) => [e.iri, { ...e, children: [] } as TocNode]));
  const top: TocNode[] = [];
  for (const n of nodes.values()) (nodes.get(n.parent)?.children ?? top).push(n);
  return top;
}

/** The chapters around a provision, outermost first */
export function ancestorsOf(entries: TocEntry[], iri: string): TocEntry[] {
  const byIri = new Map(entries.map((e) => [e.iri, e]));
  const out: TocEntry[] = [];
  for (let e = byIri.get(byIri.get(iri)?.parent ?? ""); e; e = byIri.get(e.parent)) out.unshift(e);
  return out;
}

const partOfLaw = (iri: string) => /\/suppl\/[^/]+/.exec(iri)?.[0] ?? "";

/** The articles before and after one, without leaving the 本則 or the 附則 it is in */
export function neighboursOf(entries: TocEntry[], article: string) {
  const articles = entries.filter((e) => e.type === "Article" && partOfLaw(e.iri) === partOfLaw(article));
  const i = articles.findIndex((e) => e.iri === article);
  return i < 0 ? {} : { previous: articles[i - 1], next: articles[i + 1] };
}

export const isAmendingSuppl = (iri: string) => /\/suppl\/(?!original$)[^/]+$/.test(iri);

/** Whether a provision is in a 附則 of which e-Gov has only a part */
export function isInAbridgedSuppl(entries: TocEntry[], iri: string): boolean {
  const suppl = /^.*?\/suppl\/[^/]+/.exec(iri)?.[0];
  return entries.some((e) => e.iri === suppl && e.isAbridged);
}

/** 第28条, or the title of a chapter */
export function tocLabel(e: TocEntry) {
  if (e.title && e.type !== "Article" && !e.iri.includes("/suppl/")) return e.title;
  const name = label(e.iri, () => "").replace(/^附則（.*?）(?=.)/, "").trim();
  // 民法 has four 制定文; tell them apart
  const copy = /~(\d+)$/.exec(e.iri)?.[1];
  return `${name}${copy ? `（${copy}）` : ""}${e.isAbridged ? "　抄" : ""}`;
}

/** （目的） -> 目的 */
export const bare = (caption = "") => /^（([^（）]*)）$/.exec(caption)?.[1] ?? caption;

export interface ArticleGroup<T> {
  lawId: string;
  articles: { article: string; items: T[] }[];
}

/** Gathers paragraphs, items and イロハ under their article, and articles under their law. Keeps the order. */
export function groupByArticle<T>(items: T[], iriOf: (item: T) => string): ArticleGroup<T>[] {
  const laws = new Map<string, Map<string, T[]>>();
  for (const item of items) {
    const iri = iriOf(item);
    const lawId = lawIdOf(iri) ?? "";
    const articles = laws.get(lawId) ?? new Map<string, T[]>();
    laws.set(lawId, articles);
    const article = articleOf(iri);
    articles.set(article, [...(articles.get(article) ?? []), item]);
  }
  return [...laws].map(([lawId, articles]) => ({
    lawId,
    articles: [...articles].map(([article, found]) => ({ article, items: found })),
  }));
}

/** 0: the law itself, 1: its 施行令 and 施行規則, 2: any other law */
export function closeness(lawId: string, to: string, namesOf: (id: string) => string[]): 0 | 1 | 2 {
  if (lawId === to) return 0;
  const parents = namesOf(to);
  return namesOf(lawId).some((n) => parents.some((p) => n.startsWith(`${p}施行`))) ? 1 : 2;
}

/** The law itself first, then its 施行令 and 施行規則, then the laws with the most articles */
export function sortLaws<T>(groups: ArticleGroup<T>[], lawId: string, namesOf: (id: string) => string[]) {
  return groups
    .map((g) => ({ ...g, closeness: closeness(g.lawId, lawId, namesOf) }))
    .sort((a, b) => a.closeness - b.closeness || b.articles.length - a.articles.length);
}
