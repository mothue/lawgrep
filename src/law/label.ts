// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Turns our IRIs into names people read: 個人情報保護法 第28条第1項第2号
import { BASE, NS } from "./vocab.ts";

export const IROHA = "イロハニホヘトチリヌルヲワカヨタレソツネナラムウヰノオクヤマケフコエテアサキユメミシヱヒモセス";
const NAMES: Record<string, (n: string) => string> = {
  part: (n) => `第${n}編`,
  chapter: (n) => `第${n}章`,
  section: (n) => `第${n}節`,
  subsection: (n) => `第${n}款`,
  division: (n) => `第${n}目`,
  art: (n) => numbered(n, "条"),
  para: (n) => `第${n}項`,
  item: (n) => numbered(n, "号"),
  sub1: (n) => IROHA[Number(n) - 1] ?? `（${n}）`,
  Preamble: () => "前文",
  EnactStatement: () => "制定文",
};

/** 3_2 -> 第3条の2, 38-84 -> 第38条から第84条まで */
function numbered(num: string, unit: string): string {
  const [from, to] = num.split("-");
  if (to) return `${numbered(from!, unit)}から${numbered(to, unit)}まで`;
  const [head, ...branches] = num.split("_");
  return `第${head}${unit}${branches.map((b) => `の${b}`).join("")}`;
}

export const lawIdOf = (iri: string) =>
  iri.startsWith(`${BASE}law/`) ? iri.slice(BASE.length + 4).split("/")[0] : undefined;

/** The provision a reader looks up as one unit: the article, or what stands in for one */
export function articleOf(iri: string): string {
  const m = /^.*?\/art\/[^/]+/.exec(iri) ?? /^.*?\/suppl\/[^/]+/.exec(iri) ?? /^.*?(?=\/para\/)/.exec(iri);
  return m ? m[0] : iri;
}

/** The part of the name below the article: 第1項第2号 */
export const labelInArticle = (iri: string) => pathLabel(iri.slice(articleOf(iri).length));

export function label(iri: string, lawName: (id: string) => string | undefined): string {
  if (iri.startsWith(NS)) return `:${iri.slice(NS.length)}`;
  const id = lawIdOf(iri);
  if (!id) return iri.replace("http://www.w3.org/1999/02/22-rdf-syntax-ns#", "rdf:");
  return [lawName(id) ?? id, pathLabel(iri.slice(`${BASE}law/${id}`.length))].filter(Boolean).join(" ");
}

function pathLabel(pathname: string): string {
  const path = pathname.split("/").filter(Boolean);
  let out = "";
  for (let i = 0; i < path.length; i += 2) {
    const [kind, value = ""] = [path[i]!, path[i + 1]?.replace(/~\d+$/, "")];
    if (kind === "suppl") out += value === "original" ? "附則" : `附則（${value}）`;
    else if (kind === "ref") out += ` 参照${value}`;
    else if (/Appdx/.test(kind)) out += ` 別表・様式等${value}`;
    else out += NAMES[kind]?.(value) ?? `（${value}）`;
  }
  return out.trim();
}

/** 2025年01月01日, from a date or from a moment, which is a date where the reader is */
export function dateOf(iso: string): string {
  // Swedish dates are written as in ISO 8601
  const [year, month, day] = (iso.length > 10 ? new Date(iso).toLocaleDateString("sv-SE") : iso).split("-");
  return `${year}年${month}月${day}日`;
}

export const secondsOf = (ms: number) => `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1)}秒`;
