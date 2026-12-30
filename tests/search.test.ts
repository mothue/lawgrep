// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { buildShards, findCandidates, fold, pairsOf, termsOf } from "../src/law/search/index.ts";

const texts = ["外国にある第三者への提供", "国外の第三者", "外国の提供を受ける", "ＡＢＣ株式会社", "国外と外の国"];
// Enough other articles for several shards and for gaps over 127
const filler = Array.from({ length: 3000 }, (_, i) => `第${i}号の規定${String.fromCharCode(0x4e00 + i)}${String.fromCharCode(0x5000 + i)}`);
const all = [...texts, ...filler, "外国の末尾"];
const shards = buildShards(all.map((t) => pairsOf([t])));
const search = async (query: string) => [
  ...(await findCandidates(termsOf(query), { shards: shards.length, docs: all.length }, async (i) => shards[i]!)),
];

test("returns the articles with a word in order of their numbers", async () => {
  expect(await search("外国")).toEqual([0, 2, all.length - 1]);
  expect(await search("第三者")).toEqual([0, 1]);
});

test("with several words, keeps only what has all of them", async () => {
  expect(await search("外国　提供")).toEqual([0, 2]);
  expect(await search("外国 国外")).toEqual([]);
});

test("agrees with a plain scan, whichever index file is used", async () => {
  for (const q of ["規定", "99号", "号の", all[1500]!.slice(-2), "ない言葉"]) {
    expect(await search(q)).toEqual(all.flatMap((t, i) => (t.includes(q) ? [i] : [])));
  }
});

test("folds width and case without changing the length", async () => {
  expect(await search("abc")).toEqual([3]);
  expect(fold("ＡＢＣ（１）㈱").length).toBe("ＡＢＣ（１）㈱".length);
});

test("does not search for a single character", async () => expect(await search("国")).toEqual([]));
