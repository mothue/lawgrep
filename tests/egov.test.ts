// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { expect, spyOn, test } from "bun:test";
import { EGov } from "../src/law/egov.ts";

spyOn(process.stdout, "write").mockImplementation(() => true);

/** A client that gets these answers in order, and the waits it made */
function client(...answers: (Response | Error)[]) {
  const waits: number[] = [];
  let calls = 0;
  const egov = new EGov({
    fetch: async () => {
      const a = answers[calls++];
      if (!a) throw new Error("unexpected request");
      if (a instanceof Error) throw a;
      return a;
    },
    sleep: async (ms) => waits.push(ms),
  });
  return { get: () => egov.get("x", (body) => body === "ok"), waits, calls: () => calls };
}
const status = (code: number, headers = {}) => new Response("no", { status: code, headers });

test("pauses before every request but the first", async () => {
  const c = client(new Response("ok"), new Response("ok"));
  await c.get();
  expect(c.waits).toEqual([]);
  await c.get();
  expect(c.waits).toEqual([500]);
});

test("retries 429, 5xx, network errors and truncated responses with growing pauses", async () => {
  const c = client(status(429), new Error("reset"), new Response(""), new Response("ok"));
  expect(await c.get()).toBe("ok");
  expect(c.waits).toEqual([2000, 4000, 8000]);
});

test("gives up after 3 retries", async () => {
  const c = client(status(503), status(503), status(503), status(503), new Response("ok"));
  await expect(c.get()).rejects.toThrow("HTTP 503");
  expect(c.calls()).toBe(4);
});

test("does not retry a 404", async () => {
  const c = client(status(404), new Response("ok"));
  await expect(c.get()).rejects.toThrow("HTTP 404");
  expect(c.calls()).toBe(1);
});

test("obeys Retry-After, and stops when it is too long", async () => {
  const c = client(status(429, { "Retry-After": "30" }), new Response("ok"));
  await c.get();
  expect(c.waits).toEqual([30_000]);
  const long = client(status(429, { "Retry-After": "3600" }), new Response("ok"));
  await expect(long.get()).rejects.toThrow("HTTP 429");
});
