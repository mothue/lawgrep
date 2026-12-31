// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Orders for the results that the reader can choose. All go by law; the articles of one law stay best first.
import type { Manifest } from "../manifest.ts";

export const ORDERS = { new: "公布の新しい順", old: "公布の古い順", kana: "五十音順" };
export type Order = keyof typeof ORDERS;
export const isOrder = (s: string | null | undefined): s is Order => Boolean(s) && Object.hasOwn(ORDERS, s!);

const collator = new Intl.Collator("ja");
type Laws = Manifest["laws"];
/** The reading is the last of the names, where e-Gov has one */
const readingOf = ({ names }: Laws[string]) => (/^[ぁ-んー・]+$/.test(names.at(-1)!) ? names.at(-1)! : names[0]!);

export function sortLaws(ids: Iterable<string>, order: Order, laws: Laws): string[] {
  const keys = [...ids].map((id) => ({ id, key: order === "kana" ? readingOf(laws[id]!) : laws[id]!.promulgated }));
  const compare = { new: (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0), old: (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0), kana: collator.compare }[order];
  return keys.sort((a, b) => compare(a.key, b.key)).map((k) => k.id);
}

/** Puts articles in the order of their laws. `byLaw` has the numbers of the articles of each law. */
export function sortArticles(ids: Uint32Array, laws: string[], byLaw: Record<string, number[]>, count: number): Uint32Array {
  const rank = new Uint32Array(count).fill(laws.length);
  laws.forEach((law, i) => {
    for (const id of byLaw[law] ?? []) rank[id] = i;
  });
  return ids.toSorted((a, b) => rank[a]! - rank[b]! || a - b);
}
