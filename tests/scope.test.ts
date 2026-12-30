// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import type { Doc } from "../src/law/search/doc.ts";
import { buildShards, pairsOf } from "../src/law/search/index.ts";
import { candidatesFor, readPage, type Source } from "../src/law/search/page.ts";
import { type Filter, kindsOf, lawsWithin } from "../src/law/search/filter.ts";
import { parseQuery } from "../src/law/search/query.ts";

const TEXTS = ["損害を賠償する", "胎児は、既に生まれたものとみなす", "損害の額", "胎児の損害", "外国の者"];
const docs: Doc[] = TEXTS.map((text, i) => ({ iri: `law/${i % 2 ? "b" : "a"}/art/${i}`, parts: [["", text]] }));
const shards = buildShards(TEXTS.map((t) => pairsOf([t])));
const source: Source = {
  meta: { shards: shards.length, docs: docs.length },
  loadShard: async (i) => shards[i]!,
  loadDocs: async () => docs,
  loadLaws: async () => ({ a: [0, 2, 4], b: [1, 3] }),
};
async function find(text: string, law?: string) {
  const query = parseQuery(text, law);
  const { hits } = await readPage(await candidatesFor(query, source), query, 0, source);
  return hits.map((h) => Number(h.article.split("/").at(-1)));
}

test("searches within one law", async () => {
  expect(await find("損害")).toEqual([0, 2, 3]);
  expect(await find("損害", "a")).toEqual([0, 2]);
  expect(await find("損害", "b")).toEqual([3]);
  expect(await find("損害", "ない法令")).toEqual([]);
});

test("within a law, finds even one character or an expression the index cannot help with", async () => {
  expect(await find("胎", "b")).toEqual([1, 3]);
  expect(await find("胎 損害", "b")).toEqual([3]);
  expect(await find("/[胎外]/", "b")).toEqual([1, 3]);
  expect(await find("/[胎外]/")).toEqual([1, 3, 4]);
});

test("says why when the words are too short", () => {
  expect(() => parseQuery("胎")).toThrow("2文字以上");
  expect(() => parseQuery(" ", "a")).toThrow("1文字以上");
});

test("looks further when the first candidates do not match", async () => {
  // Every one has the pairs of 甲乙丙, but only the last has them in a row
  const texts = Array.from({ length: 700 }, (_, i) => (i === 699 ? "甲乙丙" : "甲乙と乙丙"));
  const docs: Doc[] = texts.map((text, i) => ({ iri: `law/x/art/${i + 1}`, parts: [["", text]] }));
  const shards = buildShards(docs.map((d) => pairsOf([d.parts[0]![1]])));
  const source: Source = {
    meta: { shards: shards.length, docs: docs.length },
    loadShard: async (i) => shards[i]!,
    loadDocs: async (i) => docs.slice(i * 50, (i + 1) * 50),
    loadLaws: async () => ({}),
  };
  const query = parseQuery("甲乙丙");
  const page = await readPage(await candidatesFor(query, source), query, 0, source);
  expect(page.hits.map((h) => h.article)).toEqual([expect.stringContaining("law/x/art/700")]);
});

test("narrows laws by kind and year of promulgation", async () => {
  const law = (type: string, promulgated: string) => ({ short: "", names: [], num: "", size: 0, type, promulgated });
  const laws = {
    "325AC1000000100": law("Act", "1950-04-15"),
    "409AC0100000104": law("Act", "1997-07-16"),
    "129AC0000000089": law("Act", "1896-04-27"),
    "323CO0000000298": law("Act,CabinetOrder", "1948-09-11"),
    "404M50400000019": law("Rule", "1992-12-21"),
  };
  const ids = (filter: Filter) => [...(lawsWithin(filter, laws) ?? ["all"])];
  expect(ids({})).toEqual(["all"]);
  expect(ids({ kinds: [] })).toEqual(["all"]);
  expect(ids({ kinds: ["member"] })).toEqual(["325AC1000000100", "409AC0100000104"].sort((a, b) => Object.keys(laws).indexOf(a) - Object.keys(laws).indexOf(b)));
  expect(ids({ kinds: ["cabinet"] })).toEqual(["129AC0000000089"]);
  expect(ids({ kinds: ["order"] })).toEqual(["323CO0000000298"]);
  expect(ids({ kinds: ["act"], since: 1948, until: 1950 })).toEqual(["325AC1000000100", "323CO0000000298"]);
  // The ID looks like that of a 府省令, but e-Gov has it as a 規則
  expect(kindsOf("404M50400000019", { type: "Rule" })).toEqual(["rule"]);
});

test("returns only articles of the laws left, in the same order", async () => {
  const ids = async (text: string, laws: string[], law?: string) => [...(await candidatesFor(parseQuery(text, law), source, new Set(laws)))];
  expect(await ids("損害", ["a"])).toEqual([0, 2]);
  expect(await ids("損害", ["b", "ない法令"])).toEqual([3]);
  expect(await ids("/[胎外]/", ["b"])).toEqual([1, 3]);
  expect(await ids("損害", ["b"], "a")).toEqual([]);
});
