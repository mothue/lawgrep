// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { settingsIn } from "../src/web/settings.ts";

const from = (kept: Record<string, string>) => settingsIn((name) => kept[name] ?? null);
const usual = { size: "normal", dim: true, ruby: true, order: undefined, light: true, daily: false, anniversary: false };

test("reads what the reader chose, and has a value for everything else", () => {
  expect(from({})).toEqual(usual as never);
  expect(from({ size: "large", dim: "off", ruby: "on", order: "kana", light: "off", daily: "on", anniversary: "on" })).toEqual({ size: "large", dim: false, ruby: true, order: "kana", light: false, daily: true, anniversary: true });
});

test("does not mind values that it does not know", () => {
  expect(from({ size: "toString", order: "nothing", light: "", daily: "yes" })).toEqual(usual as never);
});
