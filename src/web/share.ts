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

const DESCRIPTION_LENGTH = 160;
/** A site on GitHub Pages may hold 1 GB, too little for a page for each of the 240,000 articles. The others open through 404.html. */
const hasArticlePages = (type = "") => /^(?:Act|Constitution)/.test(type);

const textOf = (doc: Doc) => {
  const text = doc.parts.map(([, t]) => t).join(" ").replace(/\s+/g, " ").trim();
  return text.length > DESCRIPTION_LENGTH ? `${text.slice(0, DESCRIPTION_LENGTH)}…` : text;
};

/** `path` is the address below the site: law/129AC0000000089/art/709 */
export interface SharedPage {
  path: string;
  title: string;
  description: string;
}

export function articlePage(doc: Doc, manifest: Manifest): SharedPage | undefined {
  const [, id, place] = /^law\/(\w+)\/(art\/[\w~-]+)$/.exec(doc.iri) ?? [];
  const law = manifest.laws[id ?? ""];
  if (!place || !law || !hasArticlePages(law.type)) return undefined;
  return { path: doc.iri, title: label(BASE + doc.iri, () => law.short) + (doc.caption ?? ""), description: textOf(doc) };
}

/** `first` is what the law begins with, which often tells its purpose */
export function lawPage(id: string, manifest: Manifest, first?: Doc): SharedPage {
  const { short, names, num, promulgated } = manifest.laws[id]!;
  const title = names[0] ?? short;
  const facts = [num, promulgated && `${dateOf(promulgated)}公布`].filter(Boolean).join("・");
  return { path: `law/${id}`, title: short === title ? title : `${title}（${short}）`, description: [facts, first && textOf(first)].filter(Boolean).join("\n") };
}

/** Fills the app's own page in, so that the address shows the law right away */
export function fillIn(html: string, { path, title, description }: SharedPage): string {
  const [name, words] = [Bun.escapeHTML(title), Bun.escapeHTML(description)];
  return withBase(html, "../".repeat(path.split("/").length - 1))
    .replace(/<title>.*?<\/title>/, () => `<title>${name} - lawgrep</title>`)
    .replace(/(<meta property="?og:title"? content=)"[^"]*"/, (_, tag) => `${tag}"${name}"`)
    .replace(/(<meta name="?description"? property="?og:description"? content=)"[^"]*"/, (_, tag) => `${tag}"${words}"`);
}

/** Without a script: browsers look ahead for files, and would look in the wrong place until it ran */
export const withBase = (html: string, base: string) => html.replace(/<base [^>]*>/, () => `<base href="${base}">`);

/** For addresses without a page of their own */
export const fallbackPage = (html: string) => withBase(html, new URL(BASE).pathname);

/** Writes the pages for all laws, and for the articles of acts */
export async function writePages(out: string, page: string, manifest: Manifest, docFiles: AsyncIterable<Doc[]>) {
  // There are 100,000 of them
  const html = page.replace(/<!--.*?-->/gs, "").replace(/\s*\n\s*/g, "\n");
  const firsts = new Map<string, Doc>();
  const folders = new Set<string>();
  const write = async (page: SharedPage) => {
    const file = `${out}/${page.path}.html`;
    const folder = dirname(file);
    if (!folders.has(folder)) await mkdir(folder, { recursive: true });
    folders.add(folder);
    await Bun.write(file, fillIn(html, page));
  };
  for await (const docs of docFiles) {
    await Promise.all(docs.map(async (doc) => {
      const id = doc.iri.split("/")[1]!;
      if (/\/art\/1$/.test(doc.iri) && !doc.iri.includes("/suppl/")) firsts.set(id, doc);
      const page = articlePage(doc, manifest);
      if (page) await write(page);
    }));
  }
  for (const id of Object.keys(manifest.laws)) await write(lawPage(id, manifest, firsts.get(id)));
}
