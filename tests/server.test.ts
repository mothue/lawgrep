// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { rm, utimes } from "node:fs/promises";
import { CACHE } from "../src/law/cache.ts";
import { DATA } from "../src/law/store.ts";
import { accessLine, serve } from "../src/web/server.ts";

const NAME = "server-test.gz";
const lines: string[] = [];
const write = spyOn(process.stdout, "write").mockImplementation((text) => !!lines.push(String(text)));
const server = serve(0);
beforeEach(() => void (lines.length = 0));
afterAll(async () => {
  write.mockRestore();
  await server.stop(true);
  await rm(`${DATA}/${NAME}`, { force: true });
});
const get = (path: string) => fetch(new URL(path, server.url));

test("logs requests for data with size and duration", async () => {
  const data = crypto.getRandomValues(new Uint8Array(50_000));
  await Bun.write(`${DATA}/${NAME}`, data);
  expect(new Uint8Array(await (await get(`/data/${NAME}`)).arrayBuffer())).toEqual(data);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatch(/INFO .*web::server .*  200  GET \/data\/server-test\.gz  50\.0KB  [\d.]+ms  127\.0\.0\.1/);
});

test("logs missing data as 404, and does not log files of the page", async () => {
  expect((await get("/data/none.gz")).status).toBe(404);
  await get("/none.js");
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatch(/WARN .*  404  GET \/data\/none\.gz  0B/);
});

test("serves nothing outside the data folder, and keeps control characters out of the terminal", async () => {
  for (const path of ["/data/..%2f..%2fpackage.json", "/..%2fpackage.json", "/data/%2e%2e%2f%2e%2e%2fpackage.json"]) expect((await get(path)).status).toBe(404);
  await get("/data/%1b[31m%0afake");
  expect(lines.at(-1)).toContain("%1b[31m%0afake");
});

test("fetches a figure from e-Gov once, then serves its own copy", async () => {
  const revision = "test_revision";
  const real = globalThis.fetch;
  const asked: string[] = [];
  const outside = spyOn(globalThis, "fetch").mockImplementation(((url: string | URL, init?: RequestInit) => {
    if (!String(url).startsWith("https://laws.e-gov.go.jp/")) return real(url, init);
    asked.push(String(url));
    if (String(url).endsWith("none.jpg")) return Promise.resolve(new Response("", { status: 404 }));
    return String(url).endsWith("down.jpg") ? Promise.reject(new Error("offline")) : Promise.resolve(new Response("picture"));
  }) as typeof fetch);
  try {
    for (let i = 0; i < 2; i++) {
      const res = await get(`/cache/figures/${revision}/a-1.jpg`);
      expect([await res.text(), res.headers.get("Content-Type")]).toEqual(["picture", "image/jpeg"]);
    }
    expect(asked).toEqual([`https://laws.e-gov.go.jp/api/2/attachment/${revision}?src=./pict/a-1.jpg`]);
    expect((await get(`/cache/figures/${revision}/none.jpg`)).status).toBe(404);
    expect((await get(`/cache/figures/${revision}/down.jpg`)).status).toBe(502);
    for (const bad of ["a.html", "..%2fa.jpg", "x/y.jpg", "a.svg"]) expect((await get(`/cache/figures/${revision}/${bad}`)).status).toBe(404);
    expect(asked).toHaveLength(3);
  } finally {
    outside.mockRestore();
    await rm(`${CACHE}/figures/${revision}`, { recursive: true, force: true });
  }
});

test("refreshes the list of versions daily, falls back to the old one, and keeps no truncated response", async () => {
  const real = globalThis.fetch;
  let body = '{"revisions":[]}';
  let count = 0;
  const outside = spyOn(globalThis, "fetch").mockImplementation(((url: string | URL, init?: RequestInit) => {
    if (!String(url).startsWith("https://laws.e-gov.go.jp/")) return real(url, init);
    count++;
    return Promise.resolve(new Response(body));
  }) as typeof fetch);
  const file = `${CACHE}/history/testlaw.json`;
  try {
    body = '{"revisions":[';
    expect((await get("/cache/history/testlaw.json")).status).toBe(502);
    body = '{"revisions":[]}';
    for (let i = 0; i < 2; i++) expect(await (await get("/cache/history/testlaw.json")).text()).toBe(body);
    expect(count).toBe(2);
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await utimes(file, old, old);
    body = "";
    expect(await (await get("/cache/history/testlaw.json")).text()).toBe('{"revisions":[]}');
    expect(count).toBe(3);
  } finally {
    outside.mockRestore();
    await rm(file, { force: true });
  }
});

test("writes sizes in readable units", () => {
  const line = (bytes: number) => accessLine({ method: "GET", path: "/data/a", status: 200, bytes, ms: 1.234, client: "::1" }, new Date(2026, 11, 30, 20, 31, 5));
  expect(line(9_762_710)).toBe("2026-12-30 20:31:05  200  GET /data/a  9.8MB  1.2ms  ::1");
  expect(line(999)).toContain("  999B  ");
});
