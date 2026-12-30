// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// 六法 at hand: serves the site from this computer, or searches from the terminal.
//
//   bun run start                    serve the site and print its address
//   bun run start 民法709条           the address of a provision, or the results for any other words
//   bun run start search 外国 第三者   print matching articles; '/外国.*提供/' is a regular expression
//                                    and '民法: 損害賠償' searches one law
import { parseArgs } from "node:util";
import { boot } from "../src/core/boot.ts";
import { log } from "../src/core/log.ts";
import { search, searchTitles } from "../src/core/terminal.ts";

const USAGE = `Read and search every law of Japan on this computer

Usage:
  bun run start                              Serve the site and print its URL
  bun run start 民法709条                     Print the URL of that article, or of a search for any other words
  bun run start search 外国 第三者             Search the articles from the terminal
  bun run start search '/外国.{0,10}提供/'     Search with a regular expression, written between slashes
  bun run start search '民法: 損害賠償'        Search within one law, given by name or law ID
  bun run start search --title 個人情報       Search laws by title, abbreviation or reading

Options:
  -l, --limit <n>    Number of results (default: 20)
  --title            With search, look for laws instead of articles
  -h, --help         Show this help

Environment:
  PORT               Port to serve on (default: 3000, or a free one if that is in use)`;

const DEFAULT_LIMIT = 20;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { help: { type: "boolean", short: "h" }, title: { type: "boolean" }, limit: { type: "string", short: "l" } },
  });
  const limit = Number(values.limit ?? DEFAULT_LIMIT);
  if (!Number.isInteger(limit) || limit < 1) throw new Error("--limit must be a whole number of 1 or more");
  if (values.help) console.log(USAGE);
  else if (positionals[0] === "search") await (values.title ? searchTitles : search)(positionals.slice(1).join(" "), limit);
  else await boot(positionals.join(" "));
} catch (e) {
  log("FAIL", "scripts::start", (e as Error).message);
  process.exit(1);
}
