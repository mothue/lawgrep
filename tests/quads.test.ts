// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { type Quad as OxigraphQuad, Store } from "oxigraph";
import { literal, namedNode, nquadsOf, quad } from "../src/law/quads.ts";

test("writes the same N-Quads as Oxigraph, each once", () => {
  const n = (name: string) => namedNode(`https://example.com/${name}`);
  const controls = Array.from({ length: 0x21 }, (_, i) => String.fromCharCode(i)).join("");
  const texts = ["民法", 'say "no" \\ yes', `${controls}\x7f\x85\u2028`, "𠮷野家", ""];
  const quads = [
    ...texts.map((text) => quad(n("s"), n("p"), literal(text), n("g"))),
    quad(n("s"), n("p"), literal("7", namedNode("http://www.w3.org/2001/XMLSchema#integer")), n("g")),
    quad(n("s"), n("p"), n("日本/法"), n("g")),
  ];
  const expected = new Store(quads as unknown as OxigraphQuad[]).dump({ format: "application/n-quads" }).trimEnd().split("\n").sort();
  expect(nquadsOf([...quads, ...quads])).toEqual(expected);
});
