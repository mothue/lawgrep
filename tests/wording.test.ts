// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";

test("the page uses short labels, not polite sentences", async () => {
  const found: string[] = [];
  for await (const file of new Bun.Glob("src/{web/**/*.{ts,tsx,html},law/search/*.ts}").scan()) {
    (await Bun.file(file).text()).split("\n").forEach((line, i) => {
      if (/です|ます|ました|ません|ましょう|でした|ください/.test(line)) found.push(`${file}:${i + 1} ${line.trim()}`);
    });
  }
  expect(found).toEqual([]);
});
