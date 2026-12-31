// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { dayOf, hashOf, lawFromDay, lawOfDay } from "../src/law/daily.ts";
import type { Manifest } from "../src/law/manifest.ts";

const law = (num: string, name: string) => ({ short: name, names: [name], num, promulgated: "", type: "Act", size: 1 });
const acts = (count: number): Manifest["laws"] => Object.fromEntries(Array.from({ length: count }, (_, i) => [`${100 + i}AC0000000001`, law("昭和二十年法律第一号", `法律${i}`)]));
const days = Array.from({ length: 365 }, (_, i) => dayOf(new Date(Date.UTC(2026, 0, 1 + i))));

test("the day is that of UTC, wherever the reader is", () => {
  expect(dayOf(new Date("2027-01-01T08:59:59+09:00"))).toBe("2026-12-31");
  expect(dayOf(new Date("2027-01-01T09:00:00+09:00"))).toBe("2027-01-01");
  expect(dayOf(new Date("2026-12-31T16:00:00-08:00"))).toBe("2027-01-01");
});

test("the hash never changes, or readers of two versions would see different laws", () => {
  expect(hashOf("2026-12-31 129AC0000000089")).toBe(2115867905);
});

test("the order of the laws makes no difference", () => {
  const laws = acts(300);
  const reversed = Object.fromEntries(Object.entries(laws).reverse());
  for (const day of days) expect(lawOfDay(day, reversed)).toBe(lawOfDay(day, laws)!);
});

test("a new law changes the choice only on days that it wins itself", () => {
  const [before, after] = [acts(300), acts(301)];
  const changed = days.filter((day) => lawOfDay(day, before) !== lawOfDay(day, after));
  expect(changed.length).toBeLessThan(10);
  for (const day of changed) expect(lawOfDay(day, after)).toBe("400AC0000000001");
});

test("the days of a year bring many different laws", () => {
  // Chance alone gives about 330 of 2,000
  expect(new Set(days.map((day) => lawOfDay(day, acts(2000)))).size).toBeGreaterThan(300);
});

test("only acts that can be read by themselves are chosen", () => {
  const laws = {
    a: law("昭和二十二年政令第一号", "ある政令"),
    b: law("平成十年法律第二号", "民法の一部を改正する法律"),
    c: law("平成十七年法律第八十七号", "会社法の施行に伴う関係法律の整備等に関する法律"),
    d: law("昭和四十一年法律第百十号", "流通業務市街地の整備に関する法律"),
  };
  for (const day of days.slice(0, 30)) expect(lawOfDay(day, laws)).toBe("d");
  expect(lawOfDay(days[0]!, { a: laws.a })).toBeUndefined();
});

const on = (promulgated: string, num: string, name: string) => ({ ...law(num, name), promulgated });

test("the second law was promulgated on the same day of another year, an act if there is one", () => {
  const laws = {
    a: on("1950-01-01", "昭和二十五年法律第一号", "刑事補償法"),
    b: on("1949-01-01", "昭和二十四年人事院規則一―一", "人事院規則"),
    c: on("1960-06-02", "昭和三十五年政令第二号", "ある政令"),
    d: on("1970-06-02", "昭和四十五年政令第三号", "ある政令の一部を改正する政令"),
    e: on("1971-12-31", "昭和四十六年法律第四号", "ある法律"),
    f: on("1972-12-30", "昭和四十七年法律第五号", "別の法律"),
  };
  for (let year = 2026; year < 2056; year++) {
    // The first card may have the only act of the day already
    if (lawOfDay(`${year}-01-01`, laws) !== "a") expect(lawFromDay(`${year}-01-01`, laws)).toBe("a");
    else expect(lawFromDay(`${year}-01-01`, laws)).toBe("b");
    expect(lawFromDay(`${year}-06-02`, laws)).toBe("c");
    expect(lawFromDay(`${year}-07-07`, laws)).toBeUndefined();
  }
});

test("a law of this very day is not from an earlier year", () => {
  expect(lawFromDay("2026-06-02", { a: on("2026-06-02", "令和八年法律第一号", "新しい法律") })).toBeUndefined();
});
