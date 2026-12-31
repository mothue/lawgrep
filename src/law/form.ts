// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// What a law was issued as, which its number tells. The type in the data is about its force: some
// orders of 1945 to 1952 are acts there as well.

/** By who can make them: the people or the Diet, the cabinet or the emperor, and the rest */
export type Rank = "act" | "order" | "rule";
export interface Form {
  name: string;
  rank: Rank;
}

const FORMS: [RegExp, string, Rank][] = [
  [/憲法/, "憲法", "act"],
  [/法律/, "法律", "act"],
  [/太政官布告/, "布告", "order"],
  [/太政官達/, "達", "order"],
  [/政令/, "政令", "order"],
  [/勅令/, "勅令", "order"],
  [/決定$/, "決定", "rule"],
  [/規則|規程/, "規則", "rule"],
  [/令/, "府省令", "rule"],
];

/** Without the year, as that of 令和 has a 令 of its own */
const withoutYear = (num: string) => num.replace(/^(?:明治|大正|昭和|平成|令和)[元〇一二三四五六七八九十]+年/, "");

/**
 * Who issued an order of a ministry or a rule, as its number tells: 内閣府 and 総務省 for
 * 平成十三年内閣府・総務省令第一号. Not who is in charge today, as many of them are gone.
 * Empty for all other laws, whose numbers do not tell.
 */
export function issuersOf(num: string): string[] {
  if (formOf(num)?.rank !== "rule") return [];
  const kind = withoutYear(num);
  // 閣令 is what the prime minister issued before the war
  if (/^閣令|内閣総理大臣決定$/.test(kind)) return ["内閣総理大臣"];
  return [...new Set(kind.replace(/第[〇一二三四五六七八九十百千]+号.*$/, "").split("・").map((name) => name.replace(/(?:規則|規程|令).*$/, "")))];
}

export function formOf(num: string): Form | undefined {
  const kind = withoutYear(num);
  const form = FORMS.find(([pattern]) => pattern.test(kind));
  return form && { name: form[1], rank: form[2] };
}
