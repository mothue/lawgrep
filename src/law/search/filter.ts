// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Narrows a search to laws of some kinds, or of some years
import { issuersOf } from "../form.ts";
import type { Manifest } from "../manifest.ts";

/** Acts are split by who put the bill forward: `cabinet` (閣法) or a `member` of the Diet (議法) */
export const KINDS = ["constitution", "act", "cabinet", "member", "order", "edict", "ministerial", "rule"] as const;
export type Kind = (typeof KINDS)[number];

/** What is left out does not narrow anything */
export interface Filter {
  kinds?: Kind[];
  /** First and last year of promulgation */
  since?: number;
  until?: number;
  /** Of orders of ministries and rules, only those that one of these issued. Other laws stay if their kind was asked for. */
  issuers?: string[];
}

type Law = Manifest["laws"][string];
const OF_TYPE: Record<string, Kind> = {
  Constitution: "constitution", Act: "act", CabinetOrder: "order", ImperialOrder: "edict", MinisterialOrdinance: "ministerial", Rule: "rule",
};
/** After the year and AC, the ID of an act has 000 for a bill of the cabinet, 100 or 010 for one of a member */
const MEMBER = /^\d{3}AC(?:1|01)/;
const CABINET = /^\d{3}AC00/;

/** Some orders have the force of an act, and are of both kinds */
export function kindsOf(id: string, { type }: Pick<Law, "type">): Kind[] {
  const kinds = type.split(",").flatMap((t) => OF_TYPE[t] ?? []);
  if (MEMBER.test(id)) kinds.push("member");
  else if (CABINET.test(id)) kinds.push("cabinet");
  return kinds;
}

export const isEmpty = ({ kinds, since, until, issuers }: Filter) => !kinds?.length && !since && !until && !issuers?.length;

/** Kinds whose numbers tell who issued them */
export const hasIssuer = (kind: Kind) => kind === "ministerial" || kind === "rule";

/** Everyone who issued one of the laws, those with the most first */
export function issuersIn(laws: Manifest["laws"]): string[] {
  const count = new Map<string, number>();
  for (const { num } of Object.values(laws)) for (const name of issuersOf(num)) count.set(name, (count.get(name) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/** IDs of the laws that fit. Undefined when all do. */
export function lawsWithin(filter: Filter | undefined, laws: Manifest["laws"]): Set<string> | undefined {
  if (!filter || isEmpty(filter)) return undefined;
  const { kinds = [], since = 0, until = Infinity, issuers = [] } = filter;
  const isIssued = ({ num }: Law) => {
    const by = issuersOf(num);
    return by.length ? by.some((name) => issuers.includes(name)) : kinds.length > 0;
  };
  const fits = (id: string, law: Law) => {
    const year = Number(law.promulgated.slice(0, 4));
    return year >= since && year <= until && (!issuers.length || isIssued(law)) && (!kinds.length || kindsOf(id, law).some((k) => kinds.includes(k)));
  };
  return new Set(Object.entries(laws).flatMap(([id, law]) => (fits(id, law) ? id : [])));
}

const NAME: Record<Kind, string> = {
  constitution: "憲法", act: "法律", cabinet: "法律（閣法）", member: "法律（議法）", order: "政令", edict: "勅令", ministerial: "府省令", rule: "規則",
};
export function describe({ kinds = [], since, until, issuers = [] }: Filter): string {
  const years = since || until ? (since === until ? `${since}年公布` : `${since ? `${since}年` : ""}〜${until ? `${until}年` : ""}公布`) : "";
  const named = (some: readonly Kind[]) => some.map((k) => NAME[k]).join("・");
  const chosen = KINDS.filter((k) => kinds.includes(k));
  const issued = issuers.length ? `${issuers.join("・")}の${named(chosen.filter(hasIssuer)) || "府省令・規則"}` : "";
  return [named(issued ? chosen.filter((k) => !hasIssuer(k)) : chosen), issued, years].filter(Boolean).join("、");
}

export function writeFilter(p: URLSearchParams, { kinds, since, until, issuers }: Filter) {
  if (issuers?.length) p.set("issuer", issuers.join(","));
  if (kinds?.length) p.set("kind", KINDS.filter((k) => kinds.includes(k)).join(","));
  if (since) p.set("since", String(since));
  if (until) p.set("until", String(until));
}
export function readFilter(p: URLSearchParams): Filter | undefined {
  const asked = p.get("kind")?.split(",") ?? [];
  const yearOf = (name: string) => (/^\d{4}$/.test(p.get(name) ?? "") ? Number(p.get(name)) : undefined);
  const filter: Filter = { kinds: KINDS.filter((k) => asked.includes(k)), since: yearOf("since"), until: yearOf("until"), issuers: p.get("issuer")?.split(",").filter(Boolean) };
  return isEmpty(filter) ? undefined : filter;
}
