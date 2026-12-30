// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { type Doc, findByRegex } from "../src/law/search/doc.ts";
import { fold } from "../src/law/search/index.ts";
import { isRegex, literalsOf, parseQuery, toggleRegex } from "../src/law/search/query.ts";

test("slashes make a regular expression", () => {
  expect(parseQuery("外国 第三者")).toEqual({ type: "words", terms: ["外国", "第三者"] });
  expect(parseQuery(" /外国.*提供/ ")).toMatchObject({ type: "regex", literals: ["外国", "提供"] });
  expect(isRegex("//")).toBe(false);
  expect(toggleRegex("外国")).toBe("/外国/");
  expect(toggleRegex("/外国/")).toBe("外国");
  expect(() => parseQuery("/(外国/")).toThrow("正規表現の構文エラー");
});

test.each([
  ["第三者.{0,10}提供", ["第三者", "提供"]],
  ["外国人?の者", ["外国", "の者"]],
  ["罰金*", []],
  ["(?:外国|国外)にある第三者", ["にある第三者"]],
  ["外国|国外", []],
  ["[外内]国法人", ["国法人"]],
  ["\\d+年以下\\p{Han}懲役", ["年以下", "懲役"]],
  ["外国{2}にある", ["にある"]],
  ["(a(b[)]c)d)ef", ["ef"]],
  ["外国+人", ["外国"]],
])("finds the characters every match of %s has", (source, expected) => {
  expect(literalsOf(source)).toEqual(expected);
});

test("the characters found are in every match", () => {
  const texts = ["外国人の者が外国の者に提供する", "国国外国法人（ＡＢＣ）にある第三者", "十年以下の懲役又は罰金", "aab abab ab", "外国国人"];
  for (const s of ["外国人?の者", "外?国法人", "国{1,3}外国", "（ＡＢＣ）", "(ab)+", "ab+?a", "外国+人", "十?年以下.懲役", "(?=外国)外国人", "^外国.+する$"]) {
    const { regex, literals } = parseQuery(`/${s}/`) as { regex: RegExp; literals: string[] };
    const found = texts.map((t) => regex.exec(fold(t))?.[0]).filter((m) => m !== undefined);
    expect(found.length).toBeGreaterThan(0);
    for (const m of found) for (const l of literals) expect(m).toContain(l);
  }
});

test("treats full and half width alike, and quotes the text as it is", () => {
  const doc: Doc = { iri: "law/x/art/1", caption: "（定義）", parts: [["/para/1", "株式会社（ＡＢＣ）をいう。"]] };
  for (const s of ["/（abc）/", "/\\(ＡＢＣ\\)/", "/社.ABC/"]) {
    expect(findByRegex(doc, (parseQuery(s) as { regex: RegExp }).regex)?.snippet.match).toContain("ＡＢＣ");
  }
  expect(findByRegex(doc, /定義/u)?.snippet.match).toBe("定義");
  // An expression that also matches nothing at all is not a hit everywhere
  expect(findByRegex(doc, /z*/u)).toBeUndefined();
});
