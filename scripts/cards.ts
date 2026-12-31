// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Draws the pictures for link previews into data/site/cards/, one for each law. Only the published site needs them.
import { log, spin } from "../src/core/log.ts";
import { dateOf } from "../src/law/label.ts";
import { DATA, readManifest } from "../src/law/store.ts";
import { BASE, NS } from "../src/law/vocab.ts";
import { drawCard } from "../src/web/card.ts";
import { DEFAULT_CARD } from "../src/web/share.ts";

const manifest = await readManifest();
const ids = Object.keys(manifest.laws);
let done = 0;
let bytes = 0;
await spin("scripts::cards", () => `Drawing... ${done} of ${ids.length} cards`, (async () => {
  const promulgated = await promulgationDates();
  await save(DEFAULT_CARD, drawCard({ title: "lawgrep", subtitle: "日本の法令の条文と、条文どうしの参照関係を調べる", facts: [["収録", `${ids.length.toLocaleString()}法令`]] }));
  for (const id of ids) {
    const { short, names, num } = manifest.laws[id]!;
    const full = names[0] ?? short;
    const day = promulgated.get(id);
    await save(id, drawCard({ title: short, subtitle: full === short ? undefined : full, facts: [["法令番号", num], ...(day ? [["公布日", dateOf(day)] as [string, string]] : [])] }));
    done++;
    // The library gives its memory back only when the event loop turns: without this, 25 GB pile up
    if (done % 50 === 0) await Bun.sleep(0);
  }
})());
log("DONE", "scripts::cards", `${DATA}/cards: ${done} cards, ${Math.round(bytes / 1e6)}MB`);

async function save(name: string, png: Uint8Array) {
  bytes += png.length;
  await Bun.write(`${DATA}/cards/${name}.png`, png);
}

/** From the metadata of all laws, line by line: as a whole it takes 345 MB */
async function promulgationDates() {
  const days = new Map<string, string>();
  const line = new RegExp(`^<${BASE}law/(\\w+)> <${NS}promulgated> "([\\d-]+)"`, "gm");
  let rest = "";
  const text = Bun.file(`${DATA}/base.nq.gz`).stream().pipeThrough(new DecompressionStream("gzip")).pipeThrough(new TextDecoderStream());
  for await (const part of text) {
    const end = part.lastIndexOf("\n") + 1;
    for (const m of (rest + part.slice(0, end)).matchAll(line)) days.set(m[1]!, m[2]!);
    rest = end ? part.slice(end) : rest + part;
  }
  return days;
}
