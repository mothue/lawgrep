// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Gives laws and articles a page of their own on a static host. Chats and social networks do not run
// the app when they preview a link, so its title and first words have to be in the page they get.
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { dateOf, label } from "../law/label.ts";
import type { Manifest } from "../law/manifest.ts";
import type { Doc } from "../law/search/doc.ts";
import { BASE } from "../law/vocab.ts";

const TEXT_LENGTH = 200;
/** Discord cuts a title after about this many Japanese letters */
const TITLE_LENGTH = 22;
/** A site on GitHub Pages may hold 1 GB, too little for a page for each of the 240,000 articles. The others open through 404.html. */
const hasArticlePages = (type = "") => /^(?:Act|Constitution)/.test(type);

const textOf = (doc: Doc) => {
  const text = doc.parts.map(([, t]) => t).join(" ").replace(/\s+/g, " ").trim();
  return text.length > TEXT_LENGTH ? `${text.slice(0, TEXT_LENGTH)}…` : text;
};

/** `path` is the address below the site: law/129AC0000000089/art/709 */
export interface SharedPage {
  path: string;
  title: string;
  description: string;
}

type Law = Manifest["laws"][string];
const factsOf = ({ num, promulgated }: Law) => [num, promulgated && `${dateOf(promulgated)}公布`].filter(Boolean).join("・");
/** 民法 第709条（不法行為による損害賠償） */
const nameOf = (doc: Doc, lawName: string) => label(BASE + doc.iri, () => lawName).trim() + (doc.caption ?? "");

export function articlePage(doc: Doc, manifest: Manifest): SharedPage | undefined {
  const [, id, place] = /^law\/(\w+)\/(art\/[\w~-]+)$/.exec(doc.iri) ?? [];
  const law = manifest.laws[id ?? ""];
  if (!place || !law || !hasArticlePages(law.type)) return undefined;
  return { path: doc.iri, title: nameOf(doc, law.short), description: [factsOf(law), textOf(doc)].filter(Boolean).join("\n") };
}

/** Where in its law a text comes: the lowest, that is the first article, says best what the law is about. Nothing for a 附則 or a table. */
export function orderOf({ iri }: Doc): number | undefined {
  const [, , kind, number = ""] = iri.split("/");
  if (!kind) return 0; // a law without articles
  if (kind === "art") return Number(number.split(/[-~]/)[0]!.replace("_", ".").replaceAll("_", ""));
  return kind === "Preamble" || kind === "EnactStatement" ? 1e6 : undefined;
}

export function lawPage(id: string, manifest: Manifest, first?: Doc): SharedPage {
  const law = manifest.laws[id]!;
  const full = law.names[0] ?? law.short;
  // The short name first, as the end may be cut off
  const title = law.short === full ? full : `${law.short}（${full}）`;
  const text = first && [nameOf(first, ""), textOf(first)].filter(Boolean).join("　");
  return { path: `law/${id}`, title, description: [title.length > TITLE_LENGTH && full, factsOf(law), text].filter(Boolean).join("\n") };
}

/** Fills the app's own page in, so that the address shows the law right away */
export function fillIn(html: string, { path, title, description }: SharedPage): string {
  const [name, words] = [Bun.escapeHTML(title), Bun.escapeHTML(description)];
  return withBase(html, "../".repeat(path.split("/").length - 1))
    .replace(/<title>.*?<\/title>/, () => `<title>${name} - lawgrep</title>`)
    .replace(/(<meta property="?og:title"? content=)"[^"]*"/, (_, tag) => `${tag}"${name}"`)
    .replace(/\s*<meta name="?description"?[^>]*>/, "") // the same again, 100,000 times
    .replace(/(<meta property="?og:description"? content=)"[^"]*"/, (_, tag) => `${tag}"${words}"`);
}

/** Without a script: browsers look ahead for files, and would look in the wrong place until it ran */
export const withBase = (html: string, base: string) => html.replace(/<base [^>]*>/, () => `<base href="${base}">`);

/** The card of the site itself */
export const DEFAULT_CARD = "lawgrep";
/** Chats want a whole URL, so this is where the site is published */
export const withCard = (html: string, name: string) =>
  html.replace(/<meta name="?twitter:card"?[^>]*>/, () => `<meta name="twitter:card" content="summary_large_image" /><meta property="og:image" content="${BASE}data/cards/${name}.png" />`);

/** For addresses without a page of their own */
export const fallbackPage = (html: string) => withBase(html, new URL(BASE).pathname);

/** Writes the pages for all laws, and for the articles of acts */
export async function writePages(out: string, page: string, manifest: Manifest, docFiles: AsyncIterable<Doc[]>, hasCards: boolean) {
  // There are 100,000 of them
  const html = page.replace(/<!--.*?-->/gs, "").replace(/\s*\n\s*/g, "\n");
  const firsts = new Map<string, { doc: Doc; order: number }>();
  const folders = new Set<string>();
  const write = async (page: SharedPage) => {
    const file = `${out}/${page.path}.html`;
    const folder = dirname(file);
    if (!folders.has(folder)) await mkdir(folder, { recursive: true });
    folders.add(folder);
    const filled = fillIn(html, page);
    await Bun.write(file, hasCards ? withCard(filled, page.path.split("/")[1]!) : filled);
  };
  for await (const docs of docFiles) {
    await Promise.all(docs.map(async (doc) => {
      const id = doc.iri.split("/")[1]!;
      const order = orderOf(doc);
      if (order !== undefined && order < (firsts.get(id)?.order ?? Infinity)) firsts.set(id, { doc, order });
      const page = articlePage(doc, manifest);
      if (page) await write(page);
    }));
  }
  for (const id of Object.keys(manifest.laws)) await write(lawPage(id, manifest, firsts.get(id)?.doc));
}
