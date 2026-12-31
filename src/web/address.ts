// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { lawIdOf } from "../law/label.ts";
import { BASE } from "../law/vocab.ts";
import type { Snippet } from "../law/search/doc.ts";
import { isOrder, type OrderChoice } from "../law/search/order.ts";
import { type Filter, readFilter, writeFilter } from "../law/search/filter.ts";

/** What is shown: a provision, the results of a search, the page about this site, or the first page */
export interface View {
  show?: string;
  /** With `show`: what a search found there, to point at once. Not part of the address. */
  found?: Snippet;
  words?: string;
  /** Narrows the search. Without words, lists the laws that fit. */
  filter?: Filter;
  /** Of the results; without it, they come as the reader's settings say */
  order?: OrderChoice;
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

/** Laws and the articles of their main provision have an address of their own; what is below those comes after the # */
const PLACE = /^(law\/\w+(?:\/art\/[\w~-]+)?)(?:\/(.+))?$/;

/** The address of a view, from where the site begins */
export function hrefOf(view: View & { q?: string }) {
  const p = new URLSearchParams();
  let path = "";
  if (view.show) {
    const [, place, below] = (view.show.startsWith(BASE) && PLACE.exec(view.show.slice(BASE.length))) || [];
    if (place) path = place;
    else p.set("show", view.show);
    if (below) p.set("at", below);
    if (view.history) p.set("history", view.history);
  } else if (view.about) p.set("about", "1");
  else {
    if (view.words) p.set("s", view.words);
    if (view.filter) writeFilter(p, view.filter);
    if (view.order) p.set("order", view.order);
  }
  if (view.q) p.set("q", view.q);
  // A slash may stand as it is after the #
  const rest = String(p).replaceAll("%2F", "/");
  return path && !rest ? path : `${path}#${rest}`;
}

/** Reads a whole URL, or what hrefOf gives. Also the IRI of any provision, and #show=, the form of the first version. */
export function viewOf(address: string): View & { q?: string } {
  const [path = "", ...hash] = address.split("#");
  const p = new URLSearchParams(hash.join("#"));
  const get = (name: string) => p.get(name) || undefined;
  const place = /(?:^|\/)(law\/.+?)\/?$/.exec(path.replace(/\?.*/, ""))?.[1];
  const show = get("show") ?? (place && [decoded(place), get("at")].filter(Boolean).join("/"));
  const order = get("order");
  return { show: show && !/^https?:/.test(show) ? BASE + show : show, history: get("history"), words: get("s"), filter: readFilter(p), order: isOrder(order) || order === "best" ? order : undefined, about: p.has("about"), q: get("q") };
}

function decoded(path: string) {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

/** What an address copied from this site shows, whichever server it was copied from */
export function viewInUrl(text: string): View | undefined {
  const view = /^https?:\/\/\S+$/.test(text.trim()) && viewOf(text.trim());
  return view && !isFirstPage(view) ? view : undefined;
}
