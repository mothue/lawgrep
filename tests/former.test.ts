// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { formerNamesIn } from "../src/law/former.ts";
import { formerNameFor, type LawNames, locate, rankLaws } from "../src/law/locate.ts";
import { BASE } from "../src/law/vocab.ts";

test("reads former names from the list in the bulk archive, only of versions in force", () => {
  const csv = `\uFEFF法令種別,法令名,旧法令名,法令ID,未施行\r\n法律,漁港及び漁場の整備等に関する法律,"漁港法,漁港漁場整備法",A,\r\n法律,"い,""ろ""",,B,\r\n法律,同じ法,同じ法,C,\r\n法律,新名法,今の法,D,○\r\n`;
  expect(formerNamesIn(csv)).toEqual({ A: ["漁港法", "漁港漁場整備法"] });
  expect(() => formerNamesIn("法令ID,法令名\r\n")).toThrow("旧法令名");
});

test("finds laws by former names, present names first", () => {
  const laws: LawNames[] = [
    { id: "a", names: ["二十歳未満ノ者ノ喫煙ノ禁止ニ関スル法律"], former: ["未成年者喫煙禁止法"] },
    { id: "b", names: ["新しい漁港の法律"], former: ["漁港法"] },
    { id: "c", names: ["漁港法"] },
  ];
  expect(rankLaws("未成年者喫煙", laws)).toEqual(["a"]);
  expect(rankLaws("漁港法", laws)).toEqual(["c", "b"]);
  expect(locate("未成年者喫煙禁止法", laws)).toEqual({ iri: `${BASE}law/a` });
  expect(formerNameFor("未成年者", laws[0]!)).toBe("未成年者喫煙禁止法");
  expect(formerNameFor("喫煙ノ禁止", laws[0]!)).toBeUndefined();
});
