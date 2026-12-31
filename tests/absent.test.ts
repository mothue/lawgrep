// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { fateOf } from "../src/law/absent.ts";
import { isLawKey, lawNamesOf, locate, nameOfLaw, rankLaws } from "../src/law/locate.ts";
import type { Manifest } from "../src/law/manifest.ts";
import { sortArticles, sortLaws } from "../src/law/search/order.ts";
import { BASE } from "../src/law/vocab.ts";

const repealed = {
  repeal_status: "Repeal", repeal_date: "1908-10-01", remain_in_force: false, current_revision_status: "Repeal",
  amendment_type: "8", amendment_enforcement_date: "1908-10-01", amendment_law_id: "140AC0000000045", amendment_law_num: "明治四十年法律第四十五号", amendment_law_title: "刑法",
};

test("tells what became of a law, and only what is certain", () => {
  const by = { id: "140AC0000000045", num: "明治四十年法律第四十五号", title: "刑法" };
  expect(fateOf(repealed)).toEqual({ status: "Repeal", date: "1908-10-01", by });
  // The last amendment is not the repeal
  expect(fateOf({ ...repealed, remain_in_force: true })).toEqual({ status: "Repeal", remains: true });
  expect(fateOf({ ...repealed, amendment_type: "3" })).toEqual({ status: "Repeal" });
  expect(fateOf({ ...repealed, repeal_date: "1908-12-01" })).toEqual({ status: "Repeal", by });
  // The manual says that these dates are not those of the law
  for (const status of ["Expire", "LossOfEffectiveness"] as const) expect(fateOf({ ...repealed, repeal_status: status })).toEqual({ status });
  expect(fateOf({ repeal_status: "None", current_revision_status: "UnEnforced", amendment_enforcement_date: "2027-04-01" })).toEqual({ status: "UnEnforced", date: "2027-04-01" });
  expect(fateOf({ repeal_status: "None", current_revision_status: "CurrentEnforced" })).toBeUndefined();
});

const law = (title: string, kana: string, promulgated: string, num = "") => ({ short: title, names: [title, kana], num, promulgated, type: "Act", size: 1 });
const manifest = {
  laws: { a: law("刑法", "けいほう", "1907-04-24"), b: law("民法", "みんぽう", "1896-04-27"), c: law("刑法施行法", "けいほうしこうほう", "1908-03-28") },
  cited: { "113DF0000000036": "旧刑法" },
  absent: { "113DF0000000036": { title: "明治十三年太政官布告第三十六号（刑法）", num: "明治十三年太政官布告第三十六号", promulgated: "1880-07-17", status: "Repeal" }, z: { title: "刑法特例法", num: "", promulgated: "", status: "Expire" } },
} as unknown as Manifest;

test("finds laws that are not in force by number, ID and name, after those that are", () => {
  const laws = lawNamesOf(manifest);
  const old = { iri: `${BASE}law/113DF0000000036` };
  for (const input of ["明治十三年太政官布告第三十六号", "明治13年太政官布告第36号", "113DF0000000036"]) expect(locate(input, laws)).toEqual(old);
  expect(rankLaws("刑法", laws)).toEqual(["a", "c", "z", "113DF0000000036"]);
  expect(locate("刑法特例法", laws)).toEqual({ iri: `${BASE}law/z` });
  expect(nameOfLaw(manifest, "z")).toBe("刑法特例法");
  // Data from before this has no such list
  expect(rankLaws("旧刑法", lawNamesOf({ ...manifest, absent: undefined }))).toEqual(["113DF0000000036"]);
});

test("knows a law number or ID in full from other words", () => {
  for (const key of ["明治四十一年内務省令第十六号", "322AC0000000060"]) expect(isLawKey(key)).toBe(true);
  for (const words of ["民法", "322AC", "明治四十一年内務省令", "明治四十一年内務省令第十六号 廃止"]) expect(isLawKey(words)).toBe(false);
});

test("sorts laws by date and by reading, and articles by their laws", () => {
  const ids = Object.keys(manifest.laws);
  expect(sortLaws(ids, "new", manifest.laws)).toEqual(["c", "a", "b"]);
  expect(sortLaws(ids, "old", manifest.laws)).toEqual(["b", "a", "c"]);
  expect(sortLaws(ids, "kana", manifest.laws)).toEqual(["a", "c", "b"]);
  const byLaw = { a: [0, 5], b: [1, 2], c: [3] };
  expect([...sortArticles(Uint32Array.of(0, 1, 3, 5), ["c", "a", "b"], byLaw, 6)]).toEqual([3, 0, 5, 1]);
});
