// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import type { Manifest } from "../src/law/manifest.ts";
import { articlePage, fallbackPage, fillIn, lawPage, orderOf } from "../src/web/share.ts";

const law = { short: "民法", names: ["民法", "みんぽう"], num: "明治二十九年法律第八十九号", promulgated: "1896-04-27", type: "Act", size: 1 };
const manifest = { laws: { "1": law, "2": { ...law, short: "ＡＩ法", names: ["人工知能法"], type: "CabinetOrder" } } } as unknown as Manifest;
const doc = { iri: "law/1/art/709", caption: "（損害賠償）", parts: [["/para/1", '故意又は"過失"によって'], ["/para/2", "あ".repeat(500)]] as [string, string][] };
const html = await Bun.file("src/web/index.html").text();

test("a page tells what an article says before any script runs", () => {
  const page = articlePage(doc, manifest)!;
  expect(page).toMatchObject({ path: "law/1/art/709", title: "民法 第709条（損害賠償）" });
  expect(page.description.length).toBeLessThan(300);
  const filled = fillIn(html, page);
  expect(filled).toContain('<base href="../../../">');
  expect(filled).toContain("<title>民法 第709条（損害賠償） - lawgrep</title>");
  expect(filled).toContain('property="og:title" content="民法 第709条（損害賠償）"');
  expect(filled).toContain('property="og:description" content="明治二十九年法律第八十九号・1896年04月27日公布\n故意又は&quot;過失&quot;によって あ');
  expect(filled).not.toContain('name="description"');
});

test("only the main provision of acts has pages for its articles, but every law has one", () => {
  expect(articlePage({ ...doc, iri: "law/2/art/1" }, manifest)).toBeUndefined();
  expect(articlePage({ ...doc, iri: "law/1/suppl/original/art/1" }, manifest)).toBeUndefined();
  expect(lawPage("2", manifest)).toEqual({ path: "law/2", title: "ＡＩ法（人工知能法）", description: "明治二十九年法律第八十九号・1896年04月27日公布" });
  expect(lawPage("1", manifest, doc).description).toStartWith("明治二十九年法律第八十九号・1896年04月27日公布\n第709条（損害賠償）　故意又は");
  expect(fillIn(html, lawPage("1", manifest, doc))).toContain('<base href="../">');
});

test("a law is introduced by its first article, or by what it has instead", () => {
  const orders = ["", "/art/1", "/art/3", "/art/3_2", "/art/38-84", "/Preamble/1"].map((place) => orderOf({ ...doc, iri: `law/1${place}` })!);
  expect(orders).toEqual(orders.toSorted((a, b) => a - b));
  for (const place of ["/suppl/original/art/1", "/AppdxTable/1"]) expect(orderOf({ ...doc, iri: `law/1${place}` })).toBeUndefined();
});

test("the page for all other addresses finds its files on GitHub Pages", () => {
  expect(fallbackPage(html)).toContain('<base href="/lawgrep/">');
});
