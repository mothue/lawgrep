// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Serves the site and rebuilds it on each page load.
import { log } from "../src/core/log.ts";
import { build } from "../src/web/build.ts";
import { serveAnywhere } from "../src/web/server.ts";

await build(false);
log("DONE", "scripts::dev", serveAnywhere(() => build(false)).url.href);
