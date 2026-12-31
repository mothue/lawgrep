// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Laws for the first page that change every day: the same ones for everybody, wherever they are and
// whichever copy of the page they use
import { formOf } from "./form.ts";
import type { Manifest } from "./manifest.ts";

type Law = Manifest["laws"][string];

/** Laws that only change others have little to read in them */
const CHANGES_OTHERS = /(?:改正|廃止)する|関係.{1,8}の整[備理]/;

/** The date in UTC, 2026-12-31, as the date on the clock depends on where the reader is */
export const dayOf = (now: Date) => now.toISOString().slice(0, 10);

/** FNV-1a, then mixed once more: without that, texts that differ in the last letter only get numbers that are close */
export function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

const isAct = (law: Law) => formOf(law.num)?.name === "法律";

/**
 * The law whose ID gives the highest hash together with the day. Copies of the data from different
 * weeks agree on it, unless the very law that wins is in only one of them. Taking the hash of the
 * day as a place in the list would give another law whenever one is added.
 */
function choose(day: string, laws: [id: string, law: Law][]): string | undefined {
  let best: { id: string; hash: number } | undefined;
  for (const [id, law] of laws) {
    if (CHANGES_OTHERS.test(law.names[0] ?? "")) continue;
    const hash = hashOf(`${day} ${id}`);
    if (!best || hash > best.hash || (hash === best.hash && id < best.id)) best = { id, hash };
  }
  return best?.id;
}

/** Any act */
export const lawOfDay = (day: string, laws: Manifest["laws"]) => choose(day, Object.entries(laws).filter(([, law]) => isAct(law)));

/** One that was promulgated on this day of an earlier year: an act, or on days without any, another law */
export function lawFromDay(day: string, laws: Manifest["laws"]): string | undefined {
  const other = lawOfDay(day, laws);
  const born = Object.entries(laws).filter(([id, law]) => id !== other && law.promulgated.slice(4) === day.slice(4) && law.promulgated < day);
  return choose(day, born.filter(([, law]) => isAct(law))) ?? choose(day, born);
}
