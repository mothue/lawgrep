// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { drawCard, HEIGHT, WIDTH, wrap } from "../src/web/card.ts";
import { withCard } from "../src/web/share.ts";

test("lines do not begin with a comma or a small letter", () => {
  const atMost = (n: number) => (line: string) => line.length <= n;
  expect(wrap("あいうえお", atMost(3))).toEqual(["あいう", "えお"]);
  expect(wrap("あいう、えお", atMost(3))).toEqual(["あい", "う、え", "お"]);
  expect(wrap("", atMost(3))).toEqual([]);
});

test("a card is a picture with room at its edges, however long the names are", async () => {
  for (const title of ["民法", "とても長い名前の法律".repeat(30)]) {
    const png = drawCard({ title, subtitle: title.repeat(2), facts: [["法令番号", title], ["施行日", "2025年09月01日"]] });
    expect(png.length).toBeLessThan(40_000);
    const image = await loadImage(Buffer.from(png));
    expect([image.width, image.height]).toEqual([WIDTH, HEIGHT]);
    const g = createCanvas(WIDTH, HEIGHT).getContext("2d");
    g.drawImage(image, 0, 0);
    const isLit = (x: number, y: number, w: number, h: number) => g.getImageData(x, y, w, h).data.some((v, i) => i % 4 === 0 && v < 180);
    expect(isLit(0, 0, WIDTH, HEIGHT)).toBe(true);
    expect(isLit(WIDTH - 40, 0, 40, HEIGHT)).toBe(false);
    expect(isLit(0, HEIGHT - 30, WIDTH, 30)).toBe(false);
  }
});

test("a page names its card with a whole URL", async () => {
  const html = withCard(await Bun.file("src/web/index.html").text(), "129AC0000000089");
  expect(html).toContain('property="og:image" content="https://mothue.github.io/lawgrep/data/cards/129AC0000000089.png"');
  expect(html).toContain('content="summary_large_image"');
});
