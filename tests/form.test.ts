// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { describe, type Filter, issuersIn, lawsWithin } from "../src/law/search/filter.ts";
import { hrefOf, viewOf } from "../src/web/address.ts";
import { formOf, issuersOf } from "../src/law/form.ts";

test("tells what a law was issued as from its number", () => {
  const forms = {
    昭和二十一年憲法: "憲法", 明治二十九年法律第八十九号: "法律", 昭和二十二年政令第五十二号: "政令", 明治十九年勅令: "勅令",
    明治五年太政官布告第三百三十七号: "布告", 明治八年太政官達第百五十二号: "達",
    "昭和十八年大蔵省・厚生省令第一号": "府省令", 昭和二十六年海上保安庁令第二号: "府省令", 明治二十二年閣令第十二号: "府省令", 平成十三年内閣府令第一号: "府省令",
    "昭和二十四年人事院規則一―一": "規則", 昭和二十九年国家公安委員会規程第二号: "規則", 令和五年八月十四日内閣総理大臣決定: "決定",
  };
  for (const [num, name] of Object.entries(forms)) expect([num, formOf(num)?.name]).toEqual([num, name]);
  // The name of the era is no kind of law
  expect(formOf("令和五年")).toBeUndefined();
});

test("tells who issued an order or a rule", () => {
  const issuers: Record<string, string[]> = {
    "平成二十三年内閣府・総務省・環境省令第一号": ["内閣府", "総務省", "環境省"],
    "令和四年カジノ管理委員会規則・国土交通省令第一号": ["カジノ管理委員会", "国土交通省"],
    "昭和二十四年人事院規則一―一": ["人事院"], "昭和二十九年国家公安委員会規程第二号": ["国家公安委員会"], "平成二十六年内閣官房令第一号": ["内閣官房"],
    "明治二十二年閣令第十二号": ["内閣総理大臣"], "令和五年八月十四日内閣総理大臣決定": ["内閣総理大臣"],
    // Their numbers do not tell who is in charge of them
    "明治二十九年法律第八十九号": [], "昭和二十二年政令第一号": [], "明治十九年勅令": [], "昭和二十一年憲法": [],
  };
  for (const [num, names] of Object.entries(issuers)) expect([num, issuersOf(num)]).toEqual([num, names]);
});

test("narrows a search to what some bodies issued, also from the address", () => {
  const law = (num: string) => ({ short: "", names: [""], num, promulgated: "2011-05-13", type: "MinisterialOrdinance", size: 1 });
  const laws = {
    a: law("平成二十三年内閣府・環境省令第一号"), b: law("平成二十三年環境省令第二号"), c: law("平成二十三年総務省令第三号"), d: law("平成二十三年財務省令第四号"),
    e: { ...law("平成二十三年法律第五号"), type: "Act" },
  };
  const within = (filter: Filter) => [...lawsWithin(filter, laws)!];
  expect(within({ issuers: ["環境省"] })).toEqual(["a", "b"]);
  // One of several is enough
  expect(within({ issuers: ["環境省", "総務省"] })).toEqual(["a", "b", "c"]);
  // An act that was asked for does not go away for having no issuer
  expect(within({ kinds: ["act", "ministerial"], issuers: ["総務省"] })).toEqual(["c", "e"]);
  expect(issuersIn(laws)).toEqual(["環境省", "内閣府", "総務省", "財務省"]);
  expect(describe({ issuers: ["環境省", "総務省"] })).toBe("環境省・総務省の府省令・規則");
  expect(describe({ kinds: ["act", "ministerial"], issuers: ["総務省"], since: 2000 })).toBe("法律、総務省の府省令、2000年〜公布");
  const view = { filter: { issuers: ["環境省", "総務省"] } };
  expect(viewOf(new URL(hrefOf(view), "https://example.com/").hash).filter).toMatchObject(view.filter);
});
