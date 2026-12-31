// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Searches from the terminal
import { styleText } from "node:util";
import { label, labelInArticle } from "../law/label.ts";
import { findLaws, lawNamesOf, nameOfLaw, splitScope } from "../law/locate.ts";
import { candidatesFor, readPage, type SearchPage, type Source } from "../law/search/page.ts";
import { isRegex, parseQuery } from "../law/search/query.ts";
import { readJson, readManifest, unzip } from "../law/store.ts";

const countOf = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** The messages of parseQuery are for the page, in Japanese */
function queryOf(words: string, law?: string) {
  try {
    return parseQuery(words, law);
  } catch {
    throw new Error(isRegex(words) ? "Invalid regular expression" : `Search words need ${law ? 1 : 2} or more characters`);
  }
}

export async function searchTitles(words: string, limit: number) {
  if (!words.trim()) throw new Error("Give part of a law's name");
  const manifest = await readManifest();
  const found = findLaws(words, isRegex(words) ? queryOf(words) : undefined, lawNamesOf(manifest));
  for (const id of found.slice(0, limit)) {
    const [title, ...others] = manifest.laws[id]?.names ?? [nameOfLaw(manifest, id)!];
    console.log(`${styleText("bold", title!)} ${styleText("dim", [id, ...others].join("  "))}`);
  }
  console.log(found.length > limit ? `Showing ${limit} of ${found.length} laws` : countOf(found.length, "law"));
}

export async function search(words: string, limit: number) {
  const manifest = await readManifest();
  const scope = splitScope(words, lawNamesOf(manifest));
  const query = queryOf(scope.words, scope.law);
  const start = performance.now();
  const source: Source = {
    meta: manifest.search,
    loadShard: (i) => unzip(`search/${i}.gz`),
    loadDocs: async (i) => readJson(`docs/${i}.gz`),
    loadLaws: () => readJson("search/laws.gz"),
  };
  const lawName = (id: string) => manifest.laws[id]?.short;
  if (scope.law) console.log(`Searching within ${lawName(scope.law) ?? scope.law}\n`);
  const ids = await candidatesFor(query, source);
  let shown = 0;
  let next: number | undefined = 0;
  // Each page is printed as soon as it is there
  while (next !== undefined && shown < limit) {
    const page: SearchPage = await readPage(ids, query, next, source);
    const hits = page.hits.slice(0, limit - shown);
    for (const { article, caption, snippet: s } of hits) {
      const place = s.source === article ? "" : `${labelInArticle(s.source)}  `;
      console.log(`${styleText("bold", label(article, lawName))} ${caption ?? ""}`);
      console.log(`  ${styleText("dim", place)}${s.before}${styleText(["yellow", "bold"], s.match)}${s.after}\n`);
    }
    shown += hits.length;
    next = hits.length < page.hits.length ? 0 : page.next;
  }
  const time = `${Math.round(performance.now() - start)}ms`;
  if (next !== undefined) console.log(`Showing the ${shown} most cited articles (${time}). For more, raise --limit or run: bun run start '${words}'`);
  else console.log(shown ? `${countOf(shown, "article")} (${time})` : `No matching articles (${time})`);
}
