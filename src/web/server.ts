// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Serves the site from this computer
import { log } from "../core/log.ts";
import { cached } from "../law/cache.ts";
import { DATA } from "../law/store.ts";
import { OUT } from "./build.ts";
import { withBase } from "./share.ts";

const DEFAULT_PORT = 3000;

const sizeOf = (bytes: number) => (bytes < 1000 ? `${bytes}B` : bytes < 1e6 ? `${(bytes / 1000).toFixed(1)}KB` : `${(bytes / 1e6).toFixed(1)}MB`);

interface Access {
  method: string;
  path: string;
  status: number;
  bytes: number;
  ms: number;
  client: string;
}

/** 2026-12-30 20:31:05  200  GET /data/base.nq.gz  9.8MB  12.3ms  127.0.0.1 */
export const accessLine = ({ method, path, status, bytes, ms, client }: Access, at = new Date()) =>
  [at.toLocaleString("sv-SE"), status, `${method} ${path}`, sizeOf(bytes), `${ms.toFixed(1)}ms`, client].join("  ");

/** The file as it is sent. `onEnd` gets what really went out, also when the reader leaves halfway. */
async function* sending(file: Bun.BunFile, onEnd: (bytes: number) => void) {
  let bytes = 0;
  try {
    for await (const chunk of file.stream()) {
      yield chunk;
      bytes += chunk.length;
    }
  } finally {
    onEnd(bytes);
  }
}

export function serve(port: number, onOpen?: () => Promise<void>) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port,
    async fetch(req, server) {
      const start = performance.now();
      // Left encoded: a decoded %2F could lead out of the folder, and control characters would reach the terminal
      const path = new URL(req.url).pathname;
      // The app works out by itself what such an address shows, so one page does for all
      const page = path === "/" ? "/index.html" : path.startsWith("/law/") ? "/index.html" : undefined;
      if (page) await onOpen?.();
      const isCached = path.startsWith("/cache/");
      const isData = isCached || path.startsWith("/data/");
      let status = 200;
      const file = isCached
        ? await cached(path.slice("/cache/".length)).catch((e: Error) => {
            log("WARN", "law::cache", `${path}: ${e.message}`);
            status = 502; // e-Gov cannot be reached
            return undefined;
          })
        : Bun.file(isData ? path.replace("/data", DATA) : `${OUT}${page ?? path}`);
      if (status === 200 && !(await file?.exists())) status = 404;
      const client = server.requestIP(req)?.address ?? "-";
      const record = (bytes: number) => {
        if (isData) log(status === 200 ? "INFO" : "WARN", "web::server", accessLine({ method: req.method, path, status, bytes, ms: performance.now() - start, client }));
      };
      if (!file || status !== 200) {
        record(0);
        return new Response(status === 404 ? "Not found" : "Bad gateway", { status });
      }
      if (!isData || req.method === "HEAD") {
        record(0);
        if (page) return new Response(withBase(await file.text(), "/"), { headers: { "Content-Type": "text/html;charset=utf-8" } });
        return new Response(file);
      }
      // Bun sends what a generator gives, but the DOM types do not know
      return new Response(sending(file, record) as unknown as BodyInit, { headers: { "Content-Type": file.type, ...(isCached && !path.endsWith(".json") && { "Cache-Control": "max-age=31536000, immutable" }) } });
    },
  });
}

/** The usual port, so that the browser keeps its settings and history, unless something else has it */
export function serveAnywhere(onOpen?: () => Promise<void>) {
  if (process.env.PORT) return serve(Number(process.env.PORT), onOpen);
  try {
    return serve(DEFAULT_PORT, onOpen);
  } catch (e) {
    if ((e as { code?: string }).code !== "EADDRINUSE") throw e;
    log("WARN", "web::server", `Port ${DEFAULT_PORT} is in use, picking a free one`);
    return serve(0, onOpen);
  }
}
