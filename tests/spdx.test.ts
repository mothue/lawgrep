// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { license } from "../package.json";

const OWN = { license: "AGPL-3.0-only", copyright: "2026 mothue" };
/** Code of others in this repository keeps its own licence */
const OTHERS: Record<string, typeof OWN> = { "src/web/bencho/": { license: "MIT", copyright: "2026 Lorenzo Cabra" } };

/** What the header says. It is at the top, in the comments of the language; only a doctype may come before it. */
function headerOf(text: string) {
  const [, license, copyright] =
    /^(?:<!doctype html>\n)?(?:\/\/|\/\*|<!--) SPDX-License-Identifier: (\S+)(?: \*\/| -->)?\n(?:\/\/|\/\*|<!--) SPDX-FileCopyrightText: (.+?)(?: \*\/| -->)?\n/.exec(text) ?? [];
  return { license, copyright };
}

test("every source file starts with the SPDX header of its licence", async () => {
  const wrong: string[] = [];
  let count = 0;
  for await (const file of new Bun.Glob("{src,scripts,tests}/**/*.{ts,tsx,css,html}").scan()) {
    count++;
    const expected = Object.entries(OTHERS).find(([folder]) => file.startsWith(folder))?.[1] ?? OWN;
    if (!Bun.deepEquals(headerOf(await Bun.file(file).text()), expected)) wrong.push(file);
  }
  expect(wrong).toEqual([]);
  expect(count).toBeGreaterThan(50);
});

test("tells a missing, wrong or misplaced header", () => {
  const header = "// SPDX-License-Identifier: AGPL-3.0-only\n// SPDX-FileCopyrightText: 2026 mothue\n";
  expect(headerOf(`${header}\ncode`)).toEqual(OWN);
  for (const text of ["code", `code\n${header}`, header.replace("AGPL-3.0-only", "MIT"), header.replace("mothue", "someone")]) expect(headerOf(text)).not.toEqual(OWN);
});

test("package.json and LICENSE name the same licence", async () => {
  expect(license).toBe(OWN.license);
  expect((await Bun.file("LICENSE").text()).trimStart()).toStartWith("GNU AFFERO GENERAL PUBLIC LICENSE\n                       Version 3");
});
