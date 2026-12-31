// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Orders for the results that the reader can choose. All go by law; the articles of one law stay best first.
import type { Manifest } from "../manifest.ts";

export const ORDERS = { new: "公布の新しい順", old: "公布の古い順", kana: "五十音順", longName: "法令名の長い順", shortName: "法令名の短い順", longText: "本文の長い順", shortText: "本文の短い順", manyArticles: "条の多い順", fewArticles: "条の少ない順" };
export type Order = keyof typeof ORDERS;
/** `best` is said only where another order would be used without it */
export type OrderChoice = Order | "best";
export const isOrder = (s: string | null | undefined): s is Order => Boolean(s) && Object.hasOwn(ORDERS, s!);

/** Whether the data can put laws in this order */
export const canSort = (order: Order, laws: Laws) => !/(?:Text|Articles)$/.test(order) || Object.values(laws)[0]?.articles !== undefined;

const collator = new Intl.Collator("ja");
type Laws = Manifest["laws"];
/** The reading is the last of the names, where e-Gov has one */
const readingOf = ({ names }: Laws[string]) => (/^[ぁ-んー・]+$/.test(names.at(-1)!) ? names.at(-1)! : names[0]!);

export const lettersIn = (name: string) => [...name].length;

export function sortLaws(ids: Iterable<string>, order: Order, laws: Laws): string[] {
  if (order === "kana") {
    const keys = [...ids].map((id) => ({ id, key: readingOf(laws[id]!) }));
    return keys.sort((a, b) => collator.compare(a.key, b.key)).map((k) => k.id);
  }
  const keyOf = (id: string) => {
    const law = laws[id]!;
    if (order.endsWith("Name")) return lettersIn(law.names[0]!);
    if (order.endsWith("Text")) return law.letters ?? 0;
    if (order.endsWith("Articles")) return law.articles ?? 0;
    return Number(law.promulgated.replaceAll("-", ""));
  };
  const direction = /^(?:old|short|few)/.test(order) ? 1 : -1;
  return [...ids].map((id) => ({ id, key: keyOf(id) })).sort((a, b) => direction * (a.key - b.key)).map((k) => k.id);
}

/** Puts articles in the order of their laws. `byLaw` has the numbers of the articles of each law. */
export function sortArticles(ids: Uint32Array, laws: string[], byLaw: Record<string, number[]>, count: number): Uint32Array {
  const rank = new Uint32Array(count).fill(laws.length);
  laws.forEach((law, i) => {
    for (const id of byLaw[law] ?? []) rank[id] = i;
  });
  return ids.toSorted((a, b) => rank[a]! - rank[b]! || a - b);
}
