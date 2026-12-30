// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Starts the site on this computer and tells how far it is
import { lawNamesOf, locate } from "../law/locate.ts";
import { readManifest } from "../law/store.ts";
import { hrefOf } from "../web/address.ts";
import { build } from "../web/build.ts";
import { serveAnywhere } from "../web/server.ts";
import { log, logLogo, spin } from "./log.ts";
import { versionText } from "./version.ts";

/** `words` are what the address it prints leads to: a provision, or a search */
export async function boot(words: string) {
  logLogo(await versionText());
  log("INFO", "core::boot", "Starting lawgrep", true);
  log("VERB", "core::boot", `Bun ${Bun.version}  ${process.platform} ${process.arch}  PID ${process.pid}`);
  const manifest = await readManifest();
  log("DONE", "law::store", `Loaded ${Object.keys(manifest.laws).length.toLocaleString()} laws, ${manifest.search.docs.toLocaleString()} articles`);
  log("VERB", "law::store", `Fetched from e-Gov on ${new Date(manifest.fetchedAt).toLocaleDateString("sv-SE")}`);
  let address = "";
  if (words) {
    const found = locate(words, lawNamesOf(manifest), undefined);
    if (found === "unknown") throw new Error(`No law matches "${words}"`);
    address = hrefOf(found === "words" ? { words } : { show: found.iri });
  }
  const startedAt = performance.now();
  await spin("web::build", "Building the site...", build(false));
  log("DONE", "web::build", `Built in ${Math.round(performance.now() - startedAt)}ms`);
  const url = serveAnywhere().url.href + address;
  log("DONE", "core::boot", `ALL SYSTEM READY  ${url}`, true);
  log("INFO", "core::boot", "Press Ctrl+C to stop");
  process.on("SIGINT", () => {
    process.stdout.write("\n");
    log("INFO", "core::boot", "Stopped");
    process.exit(0);
  });
}
