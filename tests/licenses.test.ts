// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { licensesOf } from "../src/web/licenses.ts";

test("has the licence text of everything in the site", async () => {
  const text = await licensesOf(["src/web/app.tsx", "node_modules/react/index.js", "node_modules/react/jsx-runtime.js"]);
  for (const name of ["react", "oxigraph", "tailwindcss", "Bencho", "@fontsource-variable/noto-sans-jp"]) {
    expect(text.match(new RegExp(`^${name} .*\\(.+\\)$`, "gm"))).toHaveLength(1);
  }
  expect(text).toStartWith("=".repeat(80) + "\nlawgrep (AGPL-3.0-only)");
  expect(text).toContain("e-Gov法令検索のデータをlawgrepが加工して作成");
  expect(text).toContain("SIL OPEN FONT LICENSE");
  expect(text).toContain("Copyright (c) 2026 Lorenzo Cabra");
  expect(text).toContain("aho-corasick 1.1.5");
});

test("stops the build when a package has no licence text", async () => {
  await expect(licensesOf(["node_modules/no-such-package/index.js"])).rejects.toThrow();
});
