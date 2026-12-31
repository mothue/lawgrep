// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { placeOf } from "../src/web/found.ts";

const cut = (text: string, before: string, match: string) => {
  const place = placeOf(text, { before, match });
  return place && [place[0], text.slice(...place)];
};

test("finds the words of a snippet in the text of the page", () => {
  expect(cut("借入金は、借入金の財源とする。", "", "借入金")).toEqual([0, "借入金"]);
  // The second of two, by what is before it
  expect(cut("借入金は、借入金の財源とする。", "借入金は、", "借入金")).toEqual([5, "借入金"]);
  expect(cut("あいう借入金は、借入金の財源とする。", "…借入金は、", "借入金")).toEqual([8, "借入金"]);
});

test("does not mind spaces that only one of the two has", () => {
  expect(cut("第一条　この 法律は", "第一条", "この法律")).toEqual([4, "この 法律"]);
  expect(cut("第一条この法律は", "第一条　", "この 法律")).toEqual([3, "この法律"]);
});

test("gives nothing for words that are not there", () => {
  expect(cut("この法律は", "", "政令")).toBeUndefined();
  expect(cut("この法律は", "", " ")).toBeUndefined();
  // What is before them can be missing, as in a table
  expect(cut("この法律は", "別の欄", "法律")).toEqual([2, "法律"]);
});
