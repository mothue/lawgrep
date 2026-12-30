// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// What is not in the converted data: figures, and the history of each law. It comes from e-Gov when it is
// first looked at, and is kept.
import { rename } from "node:fs/promises";
import { log } from "../core/log.ts";
import { atEGov, FIGURE_PATH } from "./remote.ts";

export const CACHE = "data/cache";
const PAUSE_MS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

const coming = new Map<string, Promise<Bun.BunFile | undefined>>();
/** One at a time, to go easy on e-Gov */
let queue: Promise<unknown> = Promise.resolve();

/** `path` as remote.ts has it. Undefined when there is no such thing. */
export async function cached(path: string): Promise<Bun.BunFile | undefined> {
  const url = atEGov(path);
  if (!url) return undefined;
  const file = Bun.file(`${CACHE}/${path}`);
  const isHeld = await file.exists();
  // Only the list of versions grows
  if (isHeld && (!path.endsWith(".json") || Date.now() - file.lastModified < DAY_MS)) return file;
  let wanted = coming.get(path);
  if (!wanted) {
    wanted = queue.then(() => download(path, url));
    queue = wanted.catch(() => {}).then(() => Bun.sleep(PAUSE_MS));
    coming.set(path, wanted);
    void wanted.catch(() => {}).then(() => coming.delete(path));
  }
  if (!isHeld) return wanted;
  return wanted.catch((e: Error) => {
    log("WARN", "law::cache", `${path}: ${e.message}, using the one from ${new Date(file.lastModified).toLocaleDateString("sv-SE")}`);
    return file;
  });
}

async function download(path: string, url: string) {
  const start = performance.now();
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = await res.bytes();
  // e-Gov sometimes sends an empty or truncated body with status 200
  if (!FIGURE_PATH.test(path) && !/(\}|<\/law_data_response>)\s*$/.test(new TextDecoder().decode(bytes.subarray(-40)))) throw new Error("empty or truncated response");
  if (!bytes.length) throw new Error("empty response");
  // Written aside first: half a file must not stay
  const to = `${CACHE}/${path}`;
  await Bun.write(`${to}.tmp`, bytes);
  await rename(`${to}.tmp`, to);
  log("INFO", "law::cache", `Fetched ${path.split("/").at(-1)} from e-Gov in ${Math.round(performance.now() - start)}ms`);
  return Bun.file(to);
}
