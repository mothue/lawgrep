// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { describe } from "../src/law/search/filter.ts";
import { backAfter, hrefOf, isFirstPage, type View, viewInUrl, viewOf } from "../src/web/address.ts";

test("views survive the trip to a URL and back", () => {
  const views: View[] = [
    { words: "損害 賠償", filter: { kinds: ["member", "order"], since: 2000, until: 2010 } },
    { filter: { kinds: ["edict"] } },
    { words: "損害賠償", order: "kana" },
    { words: "損害賠償", order: "best" },
    { about: true },
    { show: "https://example.com/law/1", history: "all" },
  ];
  for (const view of views) {
    expect(hrefOf(viewOf(hrefOf(view)))).toBe(hrefOf(view));
    expect(viewOf(hrefOf(view))).toMatchObject(view);
    expect(isFirstPage(viewOf(hrefOf(view)))).toBe(false);
  }
  expect(isFirstPage(viewOf(""))).toBe(true);
});

test("URLs of provisions are short, and the older long form still works", () => {
  const show = "https://mothue.github.io/lawgrep/law/129AC0000000089/art/1";
  expect(hrefOf({ show })).toBe("law/129AC0000000089/art/1");
  expect(viewOf(`http://127.0.0.1:3000/${hrefOf({ show })}`).show).toBe(show);
  expect(viewOf(show).show).toBe(show);
  expect(hrefOf({ show: `${show}/para/2`, history: "all" })).toBe("law/129AC0000000089/art/1#at=para/2&history=all");
  expect(viewOf(hrefOf({ show: `${show}/para/2` })).show).toBe(`${show}/para/2`);
  expect(viewOf(`${show}/para/2`).show).toBe(`${show}/para/2`);
  expect(viewOf("#show=law/129AC0000000089/art/1").show).toBe(show);
  expect(viewOf(`#show=${encodeURIComponent(show)}`).show).toBe(show);
  const suppl = "https://mothue.github.io/lawgrep/law/1/suppl/令和元年%2F/art/1";
  expect(viewOf(hrefOf({ show: suppl })).show).toBe(suppl);
  expect(viewOf(encodeURI(suppl)).show).toBe(suppl);
});

test("a URL pasted into the search box opens its view", () => {
  expect(viewInUrl("http://192.168.0.5:3000/#show=law/1/art/2")?.show).toEndWith("/law/1/art/2");
  expect(viewInUrl("https://laws.e-gov.go.jp/law/507AC0000000053")?.show).toBe("https://mothue.github.io/lawgrep/law/507AC0000000053");
  for (const text of ["損害賠償", "http://localhost:3000/", "https://mothue.github.io/lawgrep/"]) expect(viewInUrl(text)).toBeUndefined();
});

test("ignores filters in the URL that make no sense", () => {
  expect(viewOf("#s=a&kind=nothing&since=abc").filter).toBeUndefined();
  expect(viewOf("#s=a&kind=rule,nothing").filter?.kinds).toEqual(["rule"]);
  expect(viewOf("#s=a&order=nothing").order).toBeUndefined();
});

test("describes a filter in words", () => {
  expect(describe({ kinds: ["order", "member"], since: 2000 })).toBe("法律（議法）・政令、2000年〜公布");
  expect(describe({ since: 2026, until: 2026 })).toBe("2026年公布");
});

test("remembers the way back while the reader stays in the law a reference led to", () => {
  const law = (id: string, rest = "") => ({ show: `https://mothue.github.io/lawgrep/law/${id}${rest}` });
  const back = { name: "刑法 第177条", steps: 1 };
  expect(backAfter(law("129AC0000000089", "/art/1/para/1"), law("129AC0000000089", "/art/1"), back)).toEqual({ ...back, steps: 2 });
  expect(backAfter(law("129AC0000000089"), law("140AC0000000045"), back)).toBeUndefined();
  expect(backAfter(law("129AC0000000089"), { words: "損害" }, back)).toBeUndefined();
  expect(backAfter(law("129AC0000000089"), law("129AC0000000089", "/art/1"))).toBeUndefined();
});
