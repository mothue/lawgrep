// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { loadImage } from "@napi-rs/canvas";
import { drawIcon } from "../src/web/card.ts";
import { appManifest, isKept, withApp } from "../src/web/offline.ts";

test("only what makes sense on its own is kept: laws and letters, not the files of the search", () => {
  for (const path of ["data/laws/129AC0000000089.nq.gz", "data/cited/129AC0000000089.gz", "files/noto-sans-jp-0-wght-normal.woff2"]) expect(isKept(path)).toBe(true);
  for (const path of ["data/docs/1.gz", "data/search/1.gz", "data/base.nq.gz", "data/cards/lawgrep.png", "law/129AC0000000089"]) expect(isKept(path)).toBe(false);
});

test("the app opens where the site is, whatever folder that is", () => {
  const { start_url, scope, icons } = appManifest("");
  const at = "https://example.com/some/app.webmanifest";
  expect([start_url, scope].map((url) => new URL(url, at).href)).toEqual(["https://example.com/some/", "https://example.com/some/"]);
  expect(icons.map((i) => i.sizes)).toContain("512x512");
});

test("pages name the app and its icon for phones", async () => {
  const html = withApp(await Bun.file("src/web/index.html").text());
  expect(html).toContain('<link rel="manifest" href="app.webmanifest">');
  expect(html).toContain('<link rel="apple-touch-icon" href="icon-180.png">');
});

test("an icon has the size it says", async () => {
  const image = await loadImage(Buffer.from(drawIcon(180)));
  expect([image.width, image.height]).toEqual([180, 180]);
});
