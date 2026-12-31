// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Reads what people type to name a provision: 個情法28条1項, 民法第九十条, 施行規則15条の2, 29条
import { parseKanji } from "./refs.ts";
import { fold } from "./search/index.ts";
import { isRegex, type Query } from "./search/query.ts";
import { BASE } from "./vocab.ts";
import { IROHA } from "./label.ts";
import type { Manifest } from "./manifest.ts";

export interface LawNames {
  id: string;
  names: string[];
  /** Names it had before */
  former?: string[];
  num?: string;
  /** YYYY-MM-DD */
  promulgated?: string;
  /** We have no text of it, so others with a similar name come first */
  isAbsent?: boolean;
}

const D = "(?:[0-9]+|[一二三四五六七八九十百千]+)";
const LOCATION = new RegExp(
  `^(?<law>.*?)の?(?<suppl>附則)?` +
    `(?:第?(?<art>${D}条(?:の${D})*|[0-9]+(?:の[0-9]+)*(?![0-9項号])))?` +
    `(?:第?(?<para>${D})項)?` +
    `(?:第?(?<item>${D}号(?:の${D})*)(?<sub>[${IROHA}])?)?$`,
);
const toNum = (s: string) =>
  s.match(new RegExp(D, "g"))!.map((n) => (/^\d/.test(n) ? Number(n) : parseKanji(n))).join("_");
const ERAS: Record<string, number> = { 明治: 1867, 大正: 1911, 昭和: 1925, 平成: 1988, 令和: 2018 };
const COUNT = "(?:元|[0-9]+|[〇一二三四五六七八九十百千]+)";
const DATE = new RegExp(`^(?:([0-9]{4})[-/年]|(${Object.keys(ERAS).join("|")})(${COUNT})年)(${COUNT})[-/月](${COUNT})日?$`);
const countOf = (s: string) =>
  s === "元" ? 1 : /[0-9]/.test(s) ? Number(s) : /[十百千]/.test(s) ? parseKanji(s) : Number([...s].map(parseKanji).join(""));

/** 1961年12月26日, 1961-12-26 or 昭和三十六年十二月二十六日 as YYYY-MM-DD */
export function parseDate(input: string): string | undefined {
  const [, year, era, yearOfEra, month, day] = DATE.exec(normalize(input)) ?? [];
  if (!month || !day) return undefined;
  const y = year ? Number(year) : ERAS[era!]! + countOf(yearOfEra!);
  return [y, countOf(month), countOf(day)].map((n) => String(n).padStart(2, "0")).join("-");
}

/** A law number in full. Its end is no item of a provision, and a number that is nearly the same is another law. */
const LAW_NUMBER = new RegExp(`^(?:${Object.keys(ERAS).join("|")})${COUNT}年[^第号]+第${COUNT}号(?:の${COUNT})?$`);

/** Whether the text names just one law, by its number or its ID in full */
export const isLawKey = (s: string) => LAW_NUMBER.test(normalize(s)) || /^\d{3}[0-9A-Z]{12}$/i.test(normalize(s));

/** The same for 昭和三十六年郵政省令第四十号 and 昭和36年郵政省令第40号 */
const numberKeys = new Map<string, string>();
function numberKey(num: string) {
  let key = numberKeys.get(num);
  if (key === undefined) {
    key = normalize(num).replace(new RegExp(`${COUNT}(?=[年号])`, "g"), (n) => String(countOf(n)));
    numberKeys.set(num, key);
  }
  return key;
}
function lawsByNumber(input: string, laws: LawNames[]) {
  if (!/^(?:明治|大正|昭和|平成|令和).+年/.test(normalize(input))) return [];
  const key = numberKey(input);
  return laws.filter((l) => l.num && numberKey(l.num) === key).map((l) => l.id);
}

/** The start of a law ID, like 336M50001000040: year of the era and era, then kind and number */
const ID = /^[0-9]{3}[a-z][0-9a-z]*$/i;
export const isLawId = (s: string) => ID.test(normalize(s));
const normalize = (s: string) => s.normalize("NFKC").replace(/\s/g, "");
// The names of all laws are compared at every key press
const normalized = new Map<string, string>();
function normalizeName(name: string) {
  let n = normalized.get(name);
  if (n === undefined) normalized.set(name, (n = normalize(name)));
  return n;
}

/**
 * The IRI meant by `input`. "words" when it names neither a place nor, exactly, a law: then it
 * is something to search for. "unknown" when it has a place but no law we know.
 * A bare 29条 stays in `currentLaw`.
 */
export function locate(input: string, laws: LawNames[], currentLaw?: string): { iri: string } | "words" | "unknown" {
  if (input.trim().startsWith(`${BASE}law/`)) return { iri: input.trim() };
  if (isRegex(input) || splitScope(input, laws).law) return "words";
  if (parseDate(input)) return "words"; // laws of that day, to choose from
  const numbered = lawsByNumber(input, laws);
  if (numbered.length) return numbered.length === 1 ? { iri: `${BASE}law/${numbered[0]}` } : "words";
  if (LAW_NUMBER.test(normalize(input))) return "words"; // a law we do not have, but others may name it
  const g = LOCATION.exec(normalize(input))!.groups!;
  // The digits at the end of an ID are no article
  const hasPlace = !isLawId(input) && (g.suppl || g.art || g.para || g.item);
  if (!hasPlace) {
    const id = /\s/.test(input.trim()) ? undefined : rankLaws(input, laws, 0)[0];
    return id ? { iri: `${BASE}law/${id}` } : "words";
  }
  const id = g.law ? rankLaws(g.law, laws)[0] : currentLaw;
  if (!id) return "unknown";

  let iri = `${BASE}law/${id}`;
  if (g.suppl) iri += "/suppl/original";
  if (g.art) iri += `/art/${toNum(g.art)}`;
  // Items hang from a paragraph even when the article has only one
  if (g.para || g.item) iri += `/para/${g.para ? toNum(g.para) : 1}`;
  if (g.item) iri += `/item/${toNum(g.item)}`;
  if (g.sub) iri += `/sub1/${IROHA.indexOf(g.sub) + 1}`;
  return { iri };
}

/** Reads 民法: 損害賠償, a search in one law. The law is given by name or by ID. */
export function splitScope(input: string, laws: LawNames[]): { law?: string; words: string } {
  const [, name, words] = /^([^/:：]+)[:：]\s*(.*)$/s.exec(input) ?? [];
  if (!name) return { words: input };
  const law = rankLaws(name, laws)[0];
  return law ? { law, words: words! } : { words: input };
}

/** The text that splitScope reads back as a search in this law */
export function withScope(law: string, name: string, words: string, laws: LawNames[]): string {
  const text = `${name}: ${words}`;
  // Several laws can have the same name
  return splitScope(text, laws).law === law ? text : `${law}: ${words}`;
}

/** IDs of the laws whose name has the words or fits the regular expression */
export function findLaws(words: string, query: Query | undefined, laws: LawNames[]): string[] {
  if (query?.type !== "regex") return rankLaws(words, laws);
  return laws.filter((l) => [...l.names, ...(l.former ?? [])].some((n) => query.regex.exec(fold(n))?.[0])).map((l) => l.id);
}

/** IDs of the laws whose name, ID, number or date fits, best first */
export function rankLaws(input: string, laws: LawNames[], maxTier = 3): string[] {
  const query = normalize(input);
  if (!query) return [];
  if (ID.test(query)) {
    const start = query.toUpperCase();
    const fits = laws.filter((l) => l.id === start || (maxTier > 0 && l.id.startsWith(start))).map((l) => l.id);
    if (fits.length) return fits.sort((a, b) => a.length - b.length);
  }
  const date = parseDate(input);
  if (date) return laws.filter((l) => l.promulgated === date).map((l) => l.id);
  const numbered = lawsByNumber(input, laws);
  if (numbered.length) return numbered;
  if (LAW_NUMBER.test(query)) maxTier = Math.min(maxTier, 2);
  const found: { id: string; fit: Fit }[] = [];
  for (const { id, names, former, isAbsent } of laws) {
    const fit = bestFit(query, names, maxTier) ?? (former && bestFit(query, former, Math.min(maxTier, 2)));
    if (fit) found.push({ id, fit: { ...fit, tier: fit.tier + (names.includes(fit.name) ? 0 : 0.5) + (isAbsent && fit.tier ? 4 : 0) } });
  }
  return found.sort((a, b) => a.fit.tier - b.fit.tier || a.fit.length - b.fit.length).map((f) => f.id);
}

interface Fit {
  name: string;
  tier: number;
  length: number;
}

function bestFit(query: string, names: string[], maxTier: number): Fit | undefined {
  let best: Fit | undefined;
  for (const raw of names) {
    const name = normalizeName(raw);
    const tier = matchTier(query, name);
    if (tier === undefined || tier > maxTier) continue;
    if (!best || tier < best.tier || (tier === best.tier && name.length < best.length)) best = { name: raw, tier, length: name.length };
  }
  return best;
}

/** The former name that `input` finds this law by, when none of its present names has the words */
export function formerNameFor(input: string, { names, former }: Pick<LawNames, "names" | "former">): string | undefined {
  const query = normalize(input);
  return query && former && !bestFit(query, names, 3) ? bestFit(query, former, 2)?.name : undefined;
}

/** Lower is better. The last tier takes 個情法 for 個人情報保護法: same first letter, the rest in order. */
function matchTier(query: string, name: string): number | undefined {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.includes(query)) return 2;
  // So few different letters are in a reading that nearly anything would fit
  if (name[0] !== query[0] || /^[ぁ-んー]+$/.test(query)) return undefined;
  let at = 0;
  for (const c of query) {
    at = name.indexOf(c, at) + 1;
    if (at === 0) return undefined;
  }
  return 3;
}

/** What to call a law, held or not */
export const nameOfLaw = ({ laws, cited, absent }: Manifest, id: string): string | undefined => laws[id]?.short ?? absent?.[id]?.title ?? cited[id];

export const lawNamesOf = ({ laws, cited, absent = {} }: Pick<Manifest, "laws" | "cited" | "absent">): LawNames[] => [
  ...Object.entries(laws).map(([id, { names, former, num, promulgated }]) => ({ id, names, former, num, promulgated })),
  ...Object.entries(cited).flatMap(([id, title]) => (absent[id] ? [] : [{ id, names: [title] }])),
  ...Object.entries(absent).map(([id, { title, abbrevs = [], num, promulgated }]) => ({ id, names: [title, ...abbrevs], num, promulgated, isAbsent: true })),
];
