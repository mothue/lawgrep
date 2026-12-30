// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// What people type into the search box: words, or a regular expression between slashes
import { fold, termsOf } from "./index.ts";

export type Query = (
  | { type: "words"; terms: string[] }
  /** `literals` are in every match, so the index can rule out most articles before any is read */
  | { type: "regex"; regex: RegExp; literals: string[] }
) & {
  /** ID of the only law to search */
  law?: string;
};

const REGEX = /^\/(.+)\/$/s;
export const isRegex = (text: string) => REGEX.test(text.trim());

/** Turns 言葉 into /言葉/ and back */
export const toggleRegex = (text: string) => (text.trim() === "//" ? "" : (REGEX.exec(text.trim())?.[1] ?? `/${text.trim()}/`));

/** Throws, with a message for the reader, when there is nothing to search for */
export function parseQuery(text: string, law?: string): Query {
  const written = REGEX.exec(text.trim())?.[1];
  if (!written) {
    const terms = termsOf(text);
    // The index knows pairs of characters. One law is small enough to read without it.
    const least = law ? 1 : 2;
    if (!terms.some((t) => t.length >= least)) throw new Error(`条文の検索は${least}文字以上`);
    return { type: "words", terms, law };
  }
  // Articles are matched in their folded form, so （ has to become \( and Ａ has to become a
  const source = written.replace(/[^\x00-\x7f]/g, (c) => {
    const f = fold(c);
    return /[\\^$.*+?()[\]{}|/]/.test(f) ? `\\${f}` : f;
  });
  let regex: RegExp;
  try {
    regex = new RegExp(source, "iu");
  } catch {
    throw new Error("正規表現の構文エラー（かっこの対応など）");
  }
  return { type: "regex", regex, literals: literalsOf(source), law };
}

/**
 * Runs of plain characters that every match must contain. Leaves out whatever is not certain:
 * groups, classes, escapes, and characters that a quantifier makes optional.
 */
export function literalsOf(source: string): string[] {
  const out: string[] = [];
  let run: string[] = [];
  const end = () => {
    if (run.length > 1) out.push(fold(run.join("")));
    run = [];
  };
  for (let i = 0; i < source.length; ) {
    const c = String.fromCodePoint(source.codePointAt(i)!);
    if (c === "|") return [];
    if (c === "*" || c === "?" || c === "{") run.pop();
    if (/[\\^$.*+?()[\]{}]/.test(c)) {
      end();
      i = c === "(" ? skipGroup(source, i) : c === "[" ? skipClass(source, i) : c === "\\" ? skipEscape(source, i) : c === "{" ? source.indexOf("}", i) + 1 : i + 1;
    } else {
      run.push(c);
      i += c.length;
    }
  }
  end();
  return out;
}

const ESCAPE = /\\(?:[pPu]\{[^}]*\}|k<[^>]*>|x..|u....|c.|\d+|.)/suy;
function skipEscape(source: string, at: number) {
  ESCAPE.lastIndex = at;
  return at + ESCAPE.exec(source)![0].length;
}
function skipClass(source: string, at: number) {
  let i = at + 1;
  while (source[i] !== "]") i = source[i] === "\\" ? skipEscape(source, i) : i + 1;
  return i + 1;
}
function skipGroup(source: string, at: number) {
  let i = at + 1;
  while (source[i] !== ")") {
    i = source[i] === "(" ? skipGroup(source, i) : source[i] === "[" ? skipClass(source, i) : source[i] === "\\" ? skipEscape(source, i) : i + 1;
  }
  return i + 1;
}
