// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Deletes everything that is not in Git: the built site, all law data and the installed packages.
// Usage: bun run clean
// Must not import packages: it also has to run once they are gone.
import { exists, rm } from "node:fs/promises";
import { join } from "node:path";
import { log } from "../src/core/log.ts";

const ROOT = join(import.meta.dir, "..");

for (const name of ["dist", "data", "node_modules"]) {
  const path = join(ROOT, name);
  if (!(await exists(path))) {
    log("INFO", "scripts::clean", `${name}/: nothing to delete`);
    continue;
  }
  await rm(path, { recursive: true });
  log("DONE", "scripts::clean", `${name}/: deleted`);
}
log("INFO", "scripts::clean", "To set up again: bun install, bun run fetch --all, bun run convert");
