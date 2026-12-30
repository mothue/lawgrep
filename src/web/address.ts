// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { lawIdOf } from "../law/label.ts";
import { BASE } from "../law/vocab.ts";
import { type Filter, readFilter, writeFilter } from "../law/search/filter.ts";

/** What is shown: a provision, the results of a search, the page about this site, or the first page */
export interface View {
  show?: string;
  words?: string;
  /** Narrows the search. Without words, lists the laws that fit. */
  filter?: Filter;
  /** With `show`: "all" for the list of the law's versions, or the version whose changes to show */
  history?: string;
  about?: boolean;
}

/** The page a reference was followed from, kept with the entry in the history of the browser */
export interface Back {
  name: string;
  /** How many entries ago it was */
  steps: number;
}
/** The way back stays while the reader looks around in the law it led to */
export function backAfter(from: View, to: View, back?: Back): Back | undefined {
  const isSameLaw = from.show && to.show && lawIdOf(from.show) === lawIdOf(to.show);
  return back && isSameLaw ? { ...back, steps: back.steps + 1 } : undefined;
}

export const isFirstPage = (view: View) => !view.show && !view.words && !view.filter && !view.about;

/** The address of a view, kept after the # so that any static server will do */
export function hrefOf(view: View & { q?: string }) {
  const p = new URLSearchParams();
  if (view.show) {
    // Without what all IRIs begin with: law/129AC0000000089/art/1
    p.set("show", view.show.startsWith(BASE) ? view.show.slice(BASE.length) : view.show);
    if (view.history) p.set("history", view.history);
  } else if (view.about) p.set("about", "1");
  else {
    if (view.words) p.set("s", view.words);
    if (view.filter) writeFilter(p, view.filter);
  }
  if (view.q) p.set("q", view.q);
  // A slash may stand as it is after the #
  return `#${String(p).replaceAll("%2F", "/")}`;
}

export function viewOf(hash: string): View & { q?: string } {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const get = (name: string) => p.get(name) || undefined;
  const show = get("show");
  return { show: show && !/^https?:/.test(show) ? BASE + show : show, history: get("history"), words: get("s"), filter: readFilter(p), about: p.has("about"), q: get("q") };
}

/** What an address copied from this site shows, whichever server it was copied from */
export function viewInUrl(text: string): View | undefined {
  const hash = /^https?:\/\/\S*?(#\S+)$/.exec(text.trim())?.[1];
  const view = hash && viewOf(hash);
  return view && !isFirstPage(view) ? view : undefined;
}
