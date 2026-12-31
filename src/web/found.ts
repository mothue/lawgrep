// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Shows where in an article the words are that a search found: scrolls there, comes to rest, and
// then a light runs over them from left to right, which turns the colours the way a selection does.
import type { Snippet } from "../law/search/doc.ts";

const SCROLL_MS = 1000;
/** Time to see which article this is, before it moves */
const LOOK_MS = 250;
const LIGHT_MS = 1100;
/** Width of the light, in pixels and as a share of the words */
const BEAM = 160;
const BEAM_SHARE = 0.6;
/** How far down the window the words come to rest */
const REST = 0.38;

const outQuint = (t: number) => 1 - (1 - t) ** 5;

/** Where the match of a snippet is in a text, as [start, end]. Spaces do not count, as the page sets some of its own. */
export function placeOf(text: string, { before, match }: Pick<Snippet, "before" | "match">): [number, number] | undefined {
  const at: number[] = [];
  let bare = "";
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i]!)) continue;
    at.push(i);
    bare += text[i];
  }
  const words = match.replace(/\s/g, "");
  if (!words) return undefined;
  // The same words can be there more than once. What comes before them tells which are meant.
  const lead = before.replace(/^…/, "").replace(/\s/g, "");
  const withLead = bare.indexOf(lead + words);
  const start = withLead < 0 ? bare.indexOf(words) : withLead + lead.length;
  return start < 0 ? undefined : [at[start]!, at[start + words.length - 1]! + 1];
}

/** One range for each piece of text, as a range over elements also has the boxes of those */
function rangesIn(root: Element, snippet: Snippet): Range[] {
  const nodes: Text[] = [];
  // Readings stand above the text and are not part of it
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, (n) => (n.parentElement!.closest("rt") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  const place = placeOf(nodes.map((n) => n.data).join(""), snippet);
  if (!place) return [];
  const ranges: Range[] = [];
  let offset = 0;
  for (const node of nodes) {
    const start = Math.max(0, place[0] - offset);
    const end = Math.min(node.length, place[1] - offset);
    offset += node.length;
    if (start >= end) continue;
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    ranges.push(range);
  }
  return ranges;
}

function find(snippet: Snippet): Range[] {
  const places = [document.querySelector(`[data-part="${CSS.escape(snippet.source)}"]`), document.querySelector("article h1"), document.querySelector("[data-statute]")];
  for (const place of places) {
    const ranges = place ? rangesIn(place, snippet) : [];
    if (ranges.length) return ranges;
  }
  return [];
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Fast at first, with a long way to stand still. Ends early when the reader takes over. */
function scrollToRest(range: Range, signal: AbortSignal): Promise<void> {
  const top = () => range.getBoundingClientRect().top;
  // Fonts and figures that arrive on the way move the words, so this looks again in each frame
  const target = () => Math.min(Math.max(0, scrollY + top() - innerHeight * REST), document.documentElement.scrollHeight - innerHeight);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    scrollTo(0, target());
    return Promise.resolve();
  }
  return new Promise((done) => {
    const hands = new AbortController();
    const end = () => {
      hands.abort();
      done();
    };
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(type, end, { signal: hands.signal, passive: true });
    const from = scrollY;
    const start = performance.now();
    const step = () => {
      if (signal.aborted || hands.signal.aborted) return end();
      const t = Math.min(1, (performance.now() - start) / SCROLL_MS);
      scrollTo(0, from + (target() - from) * outQuint(t));
      if (t < 1) requestAnimationFrame(step);
      else end();
    };
    step();
  });
}

/** White over the page with `difference` turns black to white and back, in the light and the dark look */
async function light(ranges: Range[], signal: AbortSignal) {
  const layer = document.createElement("div");
  layer.dataset.found = "";
  layer.setAttribute("aria-hidden", "true");
  // Below the header of the page, which stays in front of the text
  layer.className = "pointer-events-none absolute top-0 left-0 z-5 mix-blend-difference";
  const rects = ranges.flatMap((range) => [...range.getClientRects()]);
  const length = rects.reduce((sum, { width }) => sum + width, 0);
  const beam = Math.max(BEAM, length * BEAM_SHARE);
  const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const runs: Animation[] = [];
  document.body.append(layer);
  // The pieces are windows on one long line, so the light goes on from the end of a line to the next
  let before = 0;
  for (const { left, top, width, height } of rects) {
    const piece = document.createElement("div");
    piece.className = "absolute overflow-hidden";
    Object.assign(piece.style, { left: `${left + scrollX}px`, top: `${top + scrollY}px`, width: `${width}px`, height: `${height}px` });
    const ray = document.createElement("div");
    ray.className = "h-full bg-white";
    piece.append(ray);
    layer.append(piece);
    if (isStill) runs.push(ray.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], LIGHT_MS));
    else {
      ray.style.width = `${beam}px`;
      ray.style.maskImage = "linear-gradient(90deg, transparent, black 35%, black 65%, transparent)";
      runs.push(ray.animate({ translate: [`${-beam - before}px`, `${length - before}px`] }, { duration: LIGHT_MS, easing: "cubic-bezier(0.4, 0, 0.4, 1)", fill: "both" }));
    }
    before += width;
  }
  const remove = () => layer.remove();
  signal.addEventListener("abort", remove, { once: true });
  await Promise.allSettled(runs.map((run) => run.finished));
  remove();
}

/** Until `signal` says that another page is there. Without the light it only goes to the words. */
export async function showFound(snippet: Snippet, signal: AbortSignal, isLit: boolean) {
  const ranges = find(snippet);
  const first = ranges[0];
  if (!first) return;
  // Words in a wide table can be beside what shows of it
  const table = first.startContainer.parentElement!.closest(".overflow-x-auto");
  if (table) table.scrollLeft += Math.max(0, first.getBoundingClientRect().right - table.getBoundingClientRect().right + 16);
  const { top, bottom } = first.getBoundingClientRect();
  if (top < innerHeight * 0.15 || bottom > innerHeight * 0.75) {
    await wait(LOOK_MS);
    if (signal.aborted) return;
    await scrollToRest(first, signal);
  }
  if (!isLit) return;
  // The article comes in with a movement of its own
  await Promise.allSettled((document.querySelector("article")?.getAnimations() ?? []).map((a) => a.finished));
  if (!signal.aborted) await light(ranges, signal);
}
