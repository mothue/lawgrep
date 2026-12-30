// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { logoFor } from "../src/core/log.ts";
import { buildNumberOf } from "../src/core/version.ts";

test("picks the logo that fits the terminal", () => {
  const head = "INFO  core::boot    ".length;
  const heights = [120, 80, 79, 60, 53, 52, 30].map((columns) => {
    const lines = logoFor(columns);
    for (const line of lines) expect(head + line.length).toBeLessThanOrEqual(columns);
    return lines.length;
  });
  expect(new Set(heights)).toEqual(new Set([9, 5, 1]));
  expect(heights).toEqual(heights.toSorted((a, b) => b - a));
  expect(logoFor(80)).toHaveLength(9);
  expect(logoFor(30)).toEqual(["lawgrep"]);
});

test("the build number changes with the source, and only then", async () => {
  const root = await mkdtemp(join(tmpdir(), "lawgrep-"));
  try {
    for (const f of ["package.json", "bun.lock", "src/b.ts", "src/web/a.ts"]) await Bun.write(join(root, f), f);
    const first = await buildNumberOf(root);
    expect(first).toMatch(/^[0-9a-f]{8}$/);
    await Bun.write(join(root, "README.md"), "not a source");
    expect(await buildNumberOf(root)).toBe(first);
    await Bun.write(join(root, "src/web/a.ts"), "changed");
    const second = await buildNumberOf(root);
    expect(second).not.toBe(first);
    await Bun.write(join(root, "scripts/c.ts"), "new");
    expect(await buildNumberOf(root)).not.toBe(second);
  } finally {
    await rm(root, { recursive: true });
  }
});

test("a plain log tells how far the work is, once for each change", async () => {
  const code = `
    import { spin } from "./src/core/log.ts";
    let done = 0;
    setTimeout(() => (done = 5), 100);
    await spin("scripts::test", () => \`\${done} of 9\`, Bun.sleep(400), 20);
  `;
  const { FORCE_COLOR, ...env } = process.env;
  const run = Bun.spawn([process.execPath, "-e", code], { cwd: join(import.meta.dir, ".."), env, stdout: "pipe" });
  const lines = (await new Response(run.stdout).text()).trimEnd().split("\n");
  expect(await run.exited).toBe(0);
  expect(lines.map((l) => l.replace(/^INFO  scripts::test +/, ""))).toEqual(["0 of 9", "5 of 9"]);
});
