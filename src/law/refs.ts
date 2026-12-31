// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Finds references to laws, articles, paragraphs and items in statute text.
// Pure string processing with no Node or DOM dependency, so the browser can reuse it.
//
// Policy: a wrong link is worse than a missing one. Anything not certain is returned
// without targets and with a reason, never guessed.

import type { AbsentLaw } from "./absent.ts";

export interface LawEntry {
  id: string;
  num: string;
  title: string;
  /** Only for laws that are not in force */
  absent?: AbsentLaw;
}

/** Where a piece of text sits. `scope` is the IRI that article paths hang from. */
export interface Unit {
  iri: string;
  text: string;
  scope: string;
  /** Unset in the main provision */
  suppl?: "original" | "amending";
  article?: string;
  para?: string;
  item?: string;
}

export type Kind =
  | "law" // 〇〇法（平成…法律第…号）, the law as a whole
  | "lawNumber" // 〇〇法（平成…法律第…号）第一条
  | "title" // 民法第一条
  | "alias" // 法第一条, after 以下「法」という
  | "own" // 第一条, 第二項
  | "relative"; // 前条, 次項

export type Reason =
  | "same" // 同法, 同条, 同項: needs the antecedent
  | "unknownLaw" // the law name before the article is not known
  | "otherVersion" // 改正前の〇〇法, when the law is not known or no longer has the provision
  | "amendingLaw" // a bare 第一条 in an amending law's 附則 means that amending law
  | "quoted" // inside 「」: words being replaced or read differently
  | "ambiguous"
  | "notFound"; // understood, but our data has no such provision

export interface Reference {
  text: string;
  start: number;
  kind?: Kind;
  targets: string[];
  reason?: Reason;
  /** End of a range in another law; the articles in between are not listed */
  openRange?: boolean;
  /**
   * Cited from a 附則, which keeps the article numbers of its day. The provision that has
   * the number now may be a different one.
   */
  dated?: boolean;
  /**
   * Cites the law as it was before or after some amendment. We hold only the current text, so
   * the target is what has the same number today. Always `dated` too.
   */
  otherVersion?: boolean;
}

const N = "[一二三四五六七八九十百千]+";
const BRANCH = `(?:の(?!一)${N}(?![つ人者種箇個分月年日以]))*`;
const ART = `第${N}条${BRANCH}`;
const PARA = `第${N}項`;
const ITEM = `第${N}号${BRANCH}`;
const LAW_NUM = `(?:明治|大正|昭和|平成|令和)[元〇一二三四五六七八九十]+年[^（）「」、。第]{1,30}第${N}号`;
const TOKEN = new RegExp(
  `(?<lawNum>${LAW_NUM})` +
    `|(?<art>${ART}|[前次同]条|前${N}条)(?<artPara>${PARA})?(?<artItem>${ITEM})?` +
    `|(?<para>${PARA}|[前次同]項|前${N}項|前各項)(?<paraItem>${ITEM})?` +
    `|(?<item>${ITEM}|[前次同]号|前${N}号|前各号)`,
  "g",
);
const CONNECTIVE = /^(?:まで)?(?:、|及び|又は|若しくは|並びに|から|、及び|、又は|、若しくは|、並びに)$/;
/**
 * 銀行法第一条又は第九条において準用する…: 第九条 is usually our own article that applies
 * the other law, not part of the list that 銀行法 started.
 */
const APPLIES_MUTATIS_MUTANDIS = new RegExp(
  `^(?:(?:、|及び|又は|若しくは|並びに|から)(?:${ART})?(?:${PARA})?(?:${ITEM})?|まで)*(?:の規定)?において(?:読み替えて)?準用する`,
);
/** 第五十条施行日, 第五十条改正後〇〇法: names of a date or a version, not references */
const PART_OF_NAME = /^(?:施行日|改正[前後](?!の)|[新旧])/;
const PROVISION_NEXT = new RegExp(`^(?:附則)?(?:${ART}|${PARA})`);
const KANJI_OR_KATAKANA = /[\p{Script=Han}\p{Script=Katakana}ー々]$/u;
const LAW_NAME_END = /(?:法|法律|令|規則|規程|条例|条約|命令|憲法|協定)$/;
const OTHER_VERSION = /(?:改正|廃止|施行)(?:前|後)の[^、。（）「」]*$/;
/** Splits 第一条の規定による改正前の会社法 into the version and the name. 廃止前の〇〇法 has no current text. */
const AMENDED = /改正(?:前|後)の([^、。（）「」]+)$/;
const TITLE_BOUNDARY = /(?:^|[、。（）「」　はがてで]|及び|又は|並びに|若しくは|準用する|規定する|[条項号]中)$/;

export function parseKanji(s: string): number {
  let total = 0;
  let digit = 0;
  for (const c of s) {
    const unit = { 十: 10, 百: 100, 千: 1000 }[c];
    if (unit) {
      total += (digit || 1) * unit;
      digit = 0;
    } else {
      digit = "〇一二三四五六七八九".indexOf(c);
    }
  }
  return total + digit;
}

/** 第三条の二 -> "3_2", the form e-Gov uses for Num */
const toNum = (s: string) => s.match(new RegExp(N, "g"))!.map(parseKanji).join("_");

export class LawIndex {
  private byNum = new Map<string, string | null>();
  private byTitle = new Map<string, string | null>();
  private titles = new Map<string, string>();
  private longest = 0;

  constructor(entries: LawEntry[]) {
    // null marks a number or title that several laws share
    const put = (m: Map<string, string | null>, k: string, id: string) =>
      m.set(k, m.has(k) && m.get(k) !== id ? null : id);
    for (const e of entries) {
      put(this.byNum, e.num, e.id);
      put(this.byTitle, e.title, e.id);
      this.titles.set(e.id, e.title);
      this.longest = Math.max(this.longest, e.title.length);
    }
  }

  number(num: string) {
    return this.byNum.get(num) ?? undefined;
  }

  titleOf(id: string) {
    return this.titles.get(id);
  }

  title(title: string) {
    return this.byTitle.get(title) ?? undefined;
  }

  /** The law whose full title ends `before` and starts at a word boundary */
  titleAtEnd(before: string) {
    for (let i = Math.max(0, before.length - this.longest); i < before.length; i++) {
      const id = this.byTitle.get(before.slice(i));
      if (id !== undefined && TITLE_BOUNDARY.test(before.slice(0, i))) return id ?? undefined;
    }
    return undefined;
  }
}

interface Loc {
  scope: string;
  article?: string;
  para?: string;
  item?: string;
}
/** `otherVersion`: the law as it was before or after some amendment */
type Resolved = { locs: Loc[]; kind: Kind; otherVersion?: boolean } | { reason: Reason };
type LawRef = { scope: string; kind: Kind; otherVersion?: boolean } | { reason: Reason };

const locIri = (l: Loc) => {
  let iri = l.scope;
  if (l.article) iri += `/art/${l.article}`;
  // An item always hangs from a paragraph, even when the article has only one
  if (l.para || l.item) iri += `/para/${l.para ?? "1"}`;
  if (l.item) iri += `/item/${l.item}`;
  return iri;
};

export class Resolver {
  /** alias -> law scope, or null when it names something we cannot link to */
  private aliases = new Map<string, { scope: string | null; article?: string; otherVersion?: boolean }>();
  /** Former names of laws, from 改正前の薬事法（昭和三十五年法律第百四十五号）; null when two laws had the name */
  private formerNames = new Map<string, string | null>();
  private aliasOwner = "";
  private articles = new Map<string, string[]>();

  /**
   * @param nodes every structural IRI of this law, in document order
   */
  constructor(
    private law: string,
    private lawIri: (id: string) => string,
    private index: LawIndex,
    private nodes: Set<string>,
  ) {
    for (const iri of nodes) {
      const m = /^(.*)\/art\/([^/]+)$/.exec(iri);
      if (!m) continue;
      const list = this.articles.get(m[1]!) ?? [];
      list.push(m[2]!);
      this.articles.set(m[1]!, list);
    }
  }

  /** Call in document order: abbreviations apply from where they are defined. */
  resolve(unit: Unit): Reference[] {
    // The original 附則 shares the main provision's abbreviations; an amending one does not
    const owner = unit.suppl === "amending" ? unit.scope : this.law;
    if (owner !== this.aliasOwner) {
      this.aliases.clear();
      this.formerNames.clear();
      this.aliasOwner = owner;
    }

    const { text } = unit;
    const refs: Reference[] = [];
    // One frame per open parenthesis
    type Frame = { prev?: Resolved; end: number; skipped: number; outer?: Resolved };
    let frames: Frame[] = [{ end: 0, skipped: 0 }];
    const opens: number[] = [];
    let quote = 0;
    let pos = 0;

    const advance = (to: number) => {
      for (; pos < to; pos++) {
        const c = text[pos];
        if (c === "「") quote++;
        else if (c === "」") quote = Math.max(0, quote - 1);
        else if (c === "（") {
          const top = frames.at(-1)!;
          frames.push({ end: pos + 1, skipped: 0, outer: top.prev && top.end === pos ? top.prev : undefined });
          opens.push(pos);
        } else if (c === "）" && frames.length > 1) {
          frames.pop();
          const open = opens.pop()!;
          const top = frames.at(-1)!;
          // Text in parentheses right after a reference does not break an enumeration
          if (top.end === open) top.end = pos + 1;
          this.define(text, open, pos, unit);
        }
      }
    };

    for (const m of text.matchAll(TOKEN)) {
      advance(m.index);
      const g = m.groups!;
      const end = m.index + m[0].length;
      if (g.lawNum) {
        const whole = quote > 0 ? undefined : this.wholeLaw(text, m.index, end, unit);
        // Some titles hold an article of their own, which is a reference already
        if (whole && whole.start >= (refs.at(-1)?.start ?? -1) + (refs.at(-1)?.text.length ?? 0)) refs.push(whole);
        advance(end);
        continue;
      }
      if (PART_OF_NAME.test(text.slice(end, end + 4))) {
        advance(end);
        continue;
      }
      const frame = frames.at(-1)!;
      const before = text.slice(0, m.index);
      // 様式第一号, 別表第二号 and the like are not items of this law
      if ((g.item ?? "").startsWith("第") && KANJI_OR_KATAKANA.test(before) && !/[条項号]$/.test(before)) {
        advance(end);
        continue;
      }
      const glue = text.slice(frame.end, m.index);
      const linked = frame.prev && CONNECTIVE.test(glue.replace(/附則$/, "")) ? frame.prev : undefined;
      let resolved: Resolved = quote > 0 ? { reason: "quoted" } : this.token(g, before, unit, linked, frame.outer);

      if (
        g.art?.startsWith("第") && linked && "locs" in linked && "locs" in resolved &&
        !this.isOwn(`${resolved.locs[0]!.scope}/`) && APPLIES_MUTATIS_MUTANDIS.test(text.slice(end))
      ) {
        resolved = { reason: "ambiguous" };
      }

      let openRange = false;
      if (linked && "locs" in resolved && "locs" in linked && glue.endsWith("から") && text.startsWith("まで", end)) {
        // What lies between two articles today says nothing about another version
        const between = resolved.otherVersion ? undefined : this.between(linked.locs.at(-1)!, resolved.locs[0]!);
        if (between) resolved = { ...resolved, locs: [...between, ...resolved.locs] };
        else openRange = true;
      }

      const ref: Reference = { text: m[0], start: m.index, targets: [] };
      if ("reason" in resolved) ref.reason = resolved.reason;
      else {
        ref.kind = resolved.kind;
        const iris = resolved.locs.map(locIri);
        // Only our own law can be checked here
        const known = iris.filter((t) => !this.isOwn(t) || this.nodes.has(t));
        if (known.length === iris.length && known.length > 0) ref.targets = known;
        else ref.reason = resolved.otherVersion ? "otherVersion" : "notFound";
        if (openRange) ref.openRange = true;
        if (ref.targets.length && unit.suppl && !ref.targets[0]!.startsWith(`${unit.scope}/`)) ref.dated = true;
        if (ref.targets.length && resolved.otherVersion) ref.dated = ref.otherVersion = true;
      }
      refs.push(ref);
      frame.prev = resolved;
      frame.end = end;
      advance(end);
    }
    advance(text.length);
    return refs;
  }

  /**
   * The law in 〇〇法（平成…号）, when no provision of it follows. The number decides which law it is.
   * The words are the title with its number, or only the number under a name the law no longer has.
   */
  private wholeLaw(text: string, start: number, end: number, unit: Unit): Reference | undefined {
    if (text[start - 1] !== "（" || !/[）。、]/.test(text[end] ?? "")) return undefined;
    const id = this.index.number(text.slice(start, end));
    if (!id || this.lawIri(id) === this.law) return undefined;
    if (PROVISION_NEXT.test(text.slice(closeAfter(text, end) + 1))) return undefined;
    const name = text.slice(0, start - 1);
    const title = this.index.titleOf(id);
    const isTitled = Boolean(title) && name.endsWith(title!);
    const from = isTitled ? name.length - title!.length : start;
    const to = !isTitled ? end : text[end] === "）" ? end + 1 : name.length;
    const ref: Reference = { text: text.slice(from, to), start: from, kind: "law", targets: [this.lawIri(id)] };
    if (OTHER_VERSION.test(name) || (isTitled && name[from - 1] === "旧")) ref.dated = ref.otherVersion = true;
    return ref;
  }

  private isOwn(iri: string) {
    return iri.startsWith(`${this.law}/`);
  }

  private token(
    g: Record<string, string | undefined>,
    before: string,
    unit: Unit,
    linked?: Resolved,
    outer?: Resolved,
  ): Resolved {
    const here: Loc = { scope: unit.scope, article: unit.article, para: unit.para, item: unit.item };
    const fixed = (s?: string) => (s ? toNum(s) : undefined);

    if (g.art) {
      if (g.art.startsWith("同")) return { reason: "same" };
      const para = fixed(g.artPara);
      const item = fixed(g.artItem);
      if (!g.art.startsWith("第")) {
        const arts = this.neighbours(g.art, unit);
        if (!arts) return { reason: "notFound" };
        return { kind: "relative", locs: arts.map((article) => ({ scope: unit.scope, article, para, item })) };
      }
      const law = this.lawBefore(before, unit, linked, outer);
      if ("reason" in law) return law;
      return { ...versionOf(law), kind: law.kind, locs: [{ scope: law.scope, article: toNum(g.art), para, item }] };
    }

    if (g.para) {
      if (g.para.startsWith("同")) return { reason: "same" };
      const item = fixed(g.paraItem);
      if (!g.para.startsWith("第")) {
        const paras = steps(g.para, unit.para);
        if (!paras) return { reason: "notFound" };
        return { kind: "relative", locs: paras.map((para) => ({ ...here, para, item })) };
      }
      const para = toNum(g.para);
      if (before.endsWith("附則")) {
        const suppl = this.supplBefore(before, unit, linked);
        return "reason" in suppl ? suppl : { ...versionOf(suppl), kind: suppl.kind, locs: [{ scope: suppl.scope, para, item }] };
      }
      if (linked) return inherit(linked, "para", (l) => ({ ...l, para, item }));
      if (outer) return { reason: "ambiguous" };
      if (KANJI_OR_KATAKANA.test(before)) return { reason: "unknownLaw" };
      return { kind: "own", locs: [{ ...here, para, item }] };
    }

    const token = g.item!;
    if (token.startsWith("同")) return { reason: "same" };
    if (!token.startsWith("第")) {
      const items = token === "前各号" && !unit.item ? undefined : steps(token, unit.item);
      if (!items) return { reason: "notFound" };
      return { kind: "relative", locs: items.map((item) => ({ ...here, item })) };
    }
    const item = toNum(token);
    if (linked) return inherit(linked, "item", (l) => ({ ...l, item }));
    if (outer) return { reason: "ambiguous" };
    return { kind: "own", locs: [{ ...here, item }] };
  }

  /** Decides which law a 第〇条 belongs to from the text in front of it */
  private lawBefore(before: string, unit: Unit, linked?: Resolved, outer?: Resolved): LawRef {
    if (before.endsWith("附則")) return this.supplBefore(before, unit, linked);
    // 前条 names no law, so nothing carries over: in a 附則, 前条及び第四条 is two different places
    if (linked && !("locs" in linked && linked.kind === "relative")) {
      if ("reason" in linked) return linked;
      return { ...versionOf(linked), kind: linked.kind, scope: linked.locs.at(-1)!.scope };
    }
    if (/同(?:法|令|規則|省令|政令|条例)$/.test(before)) return { reason: "same" };

    const named = this.nameAtEnd(before, unit);
    if (named) return named;
    if (/(?:改正|廃止|施行)(?:前|後)の$/.test(before)) return { reason: "otherVersion" };
    if (KANJI_OR_KATAKANA.test(before) || /(?:[）」]|\p{Script=Han}の)$/u.test(before)) return { reason: "unknownLaw" };

    if (unit.suppl === "amending") return { reason: "amendingLaw" };
    if (outer && !("locs" in outer && outer.locs.every((l) => this.isOwn(`${l.scope}/`)))) {
      return { reason: "ambiguous" };
    }
    return { kind: "own", scope: this.law };
  }

  /** Decides whose 附則 it is when `before` ends with 附則 */
  private supplBefore(before: string, unit: Unit, linked?: Resolved): LawRef {
    const owner = before.slice(0, -2);
    const original = (scope: string) => (scope.includes("/suppl/") ? scope : `${scope}/suppl/original`);
    // 〇〇法第十六条若しくは附則第二十二条 is the 附則 of 〇〇法
    if (linked && "locs" in linked) {
      const { scope } = linked.locs.at(-1)!;
      if (!this.isOwn(`${scope}/`)) return { ...versionOf(linked), kind: linked.kind, scope: original(scope) };
    } else if (linked && linked.reason !== "amendingLaw") {
      return linked;
    }
    if (/同(?:法|令|規則|省令|政令|条例)$/.test(owner)) return { reason: "same" };
    if (!linked) {
      const named = this.nameAtEnd(owner, unit);
      if (named) return "scope" in named ? { ...named, scope: original(named.scope) } : named;
      if (KANJI_OR_KATAKANA.test(owner) || owner.endsWith("）")) return { reason: "unknownLaw" };
    }
    return { kind: "own", scope: unit.suppl ? unit.scope : `${this.law}/suppl/original` };
  }

  /** Reads a law name ending `before`: with its number, as a full title, or as an abbreviation */
  private nameAtEnd(before: string, unit: Unit): LawRef | undefined {
    let name = before;
    let number: string | undefined;
    while (name.endsWith("）")) {
      const open = matchingOpen(name);
      if (open < 0) break;
      const inside = name.slice(open + 1, -1);
      number ??= new RegExp(`^${LAW_NUM}(?=。|、|$)`).exec(inside)?.[0];
      name = name.slice(0, open);
    }
    if (!LAW_NAME_END.test(name) && !number) {
      // An abbreviation can be any word, e.g. 「平成二十七年改正」
      return this.aliasAtEnd(name, unit);
    }
    if (OTHER_VERSION.test(name)) return this.versionAtEnd(name, number, unit) ?? { reason: "otherVersion" };
    if (number) {
      const id = this.index.number(number);
      return id ? { kind: "lawNumber", scope: this.lawIri(id) } : { reason: "unknownLaw" };
    }
    if (name.endsWith("この法律") || /この(?:政令|省令|規則|府令|命令)$/.test(name)) {
      return unit.suppl === "amending" ? { reason: "amendingLaw" } : { kind: "own", scope: this.law };
    }
    const alias = this.aliasAtEnd(name, unit);
    if (alias) return alias;
    const id = this.index.titleAtEnd(name);
    return id ? { kind: "title", scope: this.lawIri(id) } : { reason: "unknownLaw" };
  }

  /** @param fits which abbreviations to consider */
  private aliasAtEnd(before: string, unit: Unit, fits = (_alias: string) => true): LawRef | undefined {
    let best: string | undefined;
    for (const [alias, def] of this.aliases) {
      if (def.article !== undefined && def.article !== articleKey(unit)) continue;
      if (!fits(alias) || !before.endsWith(alias) || alias.length <= (best?.length ?? 0)) continue;
      // 「法」 must not match the end of 会社法
      const rest = before.slice(0, -alias.length);
      if (KANJI_OR_KATAKANA.test(rest)) continue;
      best = alias;
    }
    if (!best) return undefined;
    const def = this.aliases.get(best)!;
    return def.scope ? { ...versionOf(def), kind: "alias", scope: def.scope } : { reason: "otherVersion" };
  }

  /** The law in 改正前の〇〇法. The name has to be complete: a longer phrase may mean something else. */
  private versionAtEnd(name: string, number: string | undefined, unit: Unit): LawRef | undefined {
    // 「昭和五十四年改正前の薬事法」 can be an abbreviation as a whole
    const whole = number ? undefined : this.aliasAtEnd(name, unit, (alias) => OTHER_VERSION.test(alias));
    if (whole) return whole;
    const title = AMENDED.exec(name)?.[1];
    if (!title) return undefined;
    const alias = number ? undefined : this.aliases.get(title);
    if (alias?.scope && (alias.article === undefined || alias.article === articleKey(unit))) {
      return { kind: "alias", scope: alias.scope, otherVersion: true };
    }
    const id = number ? this.index.number(number) : (this.index.title(title) ?? this.formerNames.get(title));
    if (id && number) this.formerNames.set(title, (this.formerNames.get(title) ?? id) === id ? id : null);
    return id ? { kind: number ? "lawNumber" : "title", scope: this.lawIri(id), otherVersion: true } : undefined;
  }

  /** Records 〇〇法（平成…号。以下「△△法」という。） when text[open..close] is such a definition */
  private define(text: string, open: number, close: number, unit: Unit) {
    const inside = text.slice(open + 1, close);
    const m = new RegExp(
      `^(?:(${LAW_NUM})。)?(?:[^「」]*。)?以下(?:単に|(この[^「」]*?)において(?:単に)?)?「([^「」]+)」という。$`,
    ).exec(inside);
    if (!m) return;
    const [, number, within, alias] = m;
    const name = text.slice(0, open);
    if (!number && !LAW_NAME_END.test(name) && !name.endsWith("）")) return;

    let scope: string | null | undefined;
    let otherVersion = false;
    if (OTHER_VERSION.test(name)) {
      const law = this.versionAtEnd(name, number, unit);
      otherVersion = law !== undefined;
      scope = law && "scope" in law ? law.scope : null;
    } else {
      const id = number ? this.index.number(number) : undefined;
      if (id) scope = this.lawIri(id);
      else if (!number) {
        const law = this.nameAtEnd(name, unit);
        if (law && "scope" in law) {
          scope = law.scope;
          otherVersion = law.otherVersion ?? false;
        }
      }
    }
    if (scope === undefined) {
      // Do not let an older, different meaning of the same word survive
      this.aliases.delete(alias!);
      return;
    }
    const narrow = within !== undefined && /^この[条項号]/.test(within);
    this.aliases.set(alias!, { scope, article: narrow ? articleKey(unit) : undefined, otherVersion });
  }

  /** 前条, 次条, 前二条 */
  private neighbours(token: string, unit: Unit): string[] | undefined {
    const list = this.articles.get(unit.scope);
    const at = unit.article ? (list?.indexOf(unit.article) ?? -1) : -1;
    if (!list || at < 0) return undefined;
    const count = token.length > 2 ? parseKanji(token.slice(1, -1)) : 1;
    const found = token.startsWith("次") ? list.slice(at + 1, at + 2) : list.slice(Math.max(0, at - count), at);
    if (found.length !== count) return undefined;
    // e-Gov prints only extracts of many 附則, so the neighbour in the data may not be the real one
    if (unit.suppl) {
      const run = [...found, unit.article!].map(Number).sort((a, b) => a - b);
      if (run.some((n, i) => Number.isNaN(n) || (i > 0 && n !== run[i - 1]! + 1))) return undefined;
    }
    return found;
  }

  /** What lies strictly between two ends of a range, or undefined if we cannot tell */
  private between(from: Loc, to: Loc): Loc[] | undefined {
    if (from.scope !== to.scope) return undefined;
    if (to.item && from.item && from.article === to.article && from.para === to.para) {
      return sequence(from.item, to.item)?.map((item) => ({ ...to, item }));
    }
    if (to.para && from.para && from.article === to.article && !to.item && !from.item) {
      return sequence(from.para, to.para)?.map((para) => ({ ...to, para }));
    }
    if (to.article && from.article && !to.para && !from.para && this.isOwn(`${to.scope}/`)) {
      const list = this.articles.get(to.scope) ?? [];
      const [a, b] = [list.indexOf(from.article), list.indexOf(to.article)];
      if (a >= 0 && b > a) return list.slice(a + 1, b).map((article) => ({ scope: to.scope, article }));
    }
    return undefined;
  }
}

const versionOf = ({ otherVersion }: { otherVersion?: boolean }) => (otherVersion ? { otherVersion } : {});

const articleKey = (u: Unit) => `${u.scope}/${u.article ?? ""}`;

/** Paragraph and item steps: 前項, 次項, 前二項, 前各項 */
function steps(token: string, current?: string): string[] | undefined {
  const n = Number(current);
  if (!current || !Number.isInteger(n)) return undefined; // 二の二 and the like: order unknown here
  if (token.startsWith("次")) return [String(n + 1)];
  const middle = token.slice(1, -1);
  const count = middle === "" ? 1 : middle === "各" ? n - 1 : parseKanji(middle);
  if (count < 1 || count >= n) return undefined;
  return Array.from({ length: count }, (_, i) => String(n - count + i));
}

/** Whole numbers strictly between two; undefined when branch numbers are involved */
function sequence(from: string, to: string): string[] | undefined {
  const [a, b] = [Number(from), Number(to)];
  if (!Number.isInteger(a) || !Number.isInteger(b) || b <= a) return undefined;
  return Array.from({ length: b - a - 1 }, (_, i) => String(a + 1 + i));
}

/** 第一条第二項及び第三項: the later part takes over what the earlier part said */
function inherit(prev: Resolved, level: "para" | "item", make: (l: Loc) => Loc): Resolved {
  if ("reason" in prev) return prev;
  const last = prev.locs.at(-1)!;
  if (!last[level]) return { reason: "ambiguous" };
  return { ...versionOf(prev), kind: prev.kind, locs: [make(last)] };
}

/** Where the parenthesis that `from` is in ends */
function closeAfter(s: string, from: number): number {
  let depth = 1;
  for (let i = from; i < s.length; i++) {
    if (s[i] === "（") depth++;
    else if (s[i] === "）" && --depth === 0) return i;
  }
  return s.length;
}

function matchingOpen(s: string): number {
  let depth = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    if (s[i] === "）") depth++;
    else if (s[i] === "（" && --depth === 0) return i;
  }
  return -1;
}
