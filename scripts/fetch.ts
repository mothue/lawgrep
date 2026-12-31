// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Downloads current laws from e-Gov into data/xml/, and the list of all laws (used to turn
// law numbers and titles into IDs) into data/law-index.json.
// Usage: bun run fetch [law ID...]   these laws, from the API
//        bun run fetch --all         every law, from the one bulk archive
//        bun run fetch --figures     every picture and form, about 3.6 GB, for use without a connection to e-Gov
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { log, spin } from "../src/core/log.ts";
import { type AbsentLaw, fateOf } from "../src/law/absent.ts";
import { EGov } from "../src/law/egov.ts";
import { CACHE } from "../src/law/cache.ts";
import { FORMER, FORMER_LIST, formerNamesIn } from "../src/law/former.ts";
import { FIGURE_PATH } from "../src/law/remote.ts";
import type { LawEntry } from "../src/law/refs.ts";

const DEFAULT_LAWS = [
  "415AC0000000057", // Act on the Protection of Personal Information
  "415CO0000000507", // its Cabinet Order
  "428M60020000003", // its enforcement rules
];
const OUT = "data/xml";
const INDEX = "data/law-index.json";
const BULK_URL = "https://laws.e-gov.go.jp/bulkdownload?file_section=1&only_xml_flag=true";
const BULK = "data/all_xml.zip";
const FIELD_URL = "https://laws.e-gov.go.jp/bulkdownload?file_section=2&only_xml_flag=false&category_cd=";
const FIELDS = 50;
const FIGURES = `${CACHE}/figures`;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The API's own field names, as in its XML responses */
interface ListedLaw {
  law_info: { law_id: string; law_num: string; [field: string]: unknown };
  revision_info: { law_revision_id: string; law_title: string; [field: string]: unknown };
}

const egov = new EGov();
await mkdir(OUT, { recursive: true });
if (process.argv.includes("--figures")) await fetchFigures();
else if (process.argv.includes("--all")) await fetchAll();
else await fetchSome(process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_LAWS);

async function fetchSome(ids: string[]) {
  const bad = ids.filter((id) => !/^[0-9A-Za-z]+$/.test(id));
  if (bad.length) throw new Error(`Not a law ID: ${bad.join(", ")}`);
  for (const id of ids) {
    const xml = await egov.get(`law_data/${id}?response_format=xml&law_full_text_format=xml`, (body) =>
      body.trimEnd().endsWith("</law_data_response>"),
    );
    await Bun.write(`${OUT}/${id}.xml`, xml);
    log("DONE", "scripts::fetch", `${OUT}/${id}.xml`);
  }
  if (await isFresh(INDEX)) log("INFO", "scripts::fetch", `${INDEX}: fetched within the last 24 hours`);
  else await fetchIndex();
}

async function fetchAll() {
  const laws = await fetchIndex();
  if (await isFresh(BULK)) log("INFO", "scripts::fetch", `${BULK}: fetched within the last 24 hours`);
  else {
    const res = await spin("scripts::fetch", "Asking e-Gov for all laws...", fetch(BULK_URL, { signal: AbortSignal.timeout(20 * 60_000) }));
    if (!res.ok) throw new Error(`Bulk download: HTTP ${res.status}`);
    await save(res, `${BULK}.tmp`, "all laws");
    await rename(`${BULK}.tmp`, BULK);
  }

  // The archive also holds versions that are not in force yet. The list names the current one.
  const names = new Set((await Bun.$`unzip -Z1 ${BULK}`.text()).split("\n"));
  const current = laws.flatMap((law) => {
    const revision = law.revision_info.law_revision_id;
    const path = `${revision}/${revision}.xml`;
    return /^\w+$/.test(revision) && names.has(path) ? [{ law, path }] : [];
  });
  log("INFO", "scripts::fetch", `${current.length} of ${laws.length} laws have a current text`);
  if (current.length < laws.length * 0.8) throw new Error("Too few laws have text. The format of the bulk file may have changed");

  await Bun.write(FORMER, JSON.stringify(formerNamesIn(await Bun.$`unzip -p ${BULK} ${FORMER_LIST}`.text())));

  let done = 0;
  await spin("scripts::fetch", () => `Extracting... ${done} of ${current.length} laws`, (async () => {
    const temporary = "data/bulk";
    await rm(temporary, { recursive: true, force: true });
    for (let i = 0; i < current.length; i += 200) {
      const batch = current.slice(i, i + 200);
      await Bun.$`unzip -q -d ${temporary} ${BULK} ${batch.map((c) => c.path)}`;
      for (const { law, path } of batch) {
        const text = await Bun.file(`${temporary}/${path}`).text();
        await Bun.write(`${OUT}/${law.law_info.law_id}.xml`, likeApiResponse(law, text));
        done++;
      }
      await rm(temporary, { recursive: true, force: true });
    }
  })());
  // Laws that were repealed since the last run
  const keep = new Set(current.map((c) => `${c.law.law_info.law_id}.xml`));
  for (const file of await readdir(OUT)) if (!keep.has(file)) await rm(`${OUT}/${file}`);
  log("DONE", "scripts::fetch", `${OUT}: ${current.length} laws`);
}

/** e-Gov offers the figures only field by field, together with the texts */
async function fetchFigures() {
  const current = new Set((await fetchIndex()).map((l) => l.revision_info.law_revision_id));
  const archive = "data/figures.zip";
  const temporary = "data/figures.tmp";
  let count = 0;
  for (let field = 1; field <= FIELDS; field++) {
    const name = `${field} of ${FIELDS}`;
    // An interrupted run goes on where it stopped
    const done = `${FIGURES}/.done/${field}`;
    if (await isFresh(done)) {
      log("INFO", "scripts::fetch", `Figures, field ${name}: fetched within the last 24 hours`);
      continue;
    }
    const res = await spin("scripts::fetch", `Asking e-Gov for figures, field ${name}...`, fetch(`${FIELD_URL}${field}`, { signal: AbortSignal.timeout(30 * 60_000) }));
    if (!res.ok || res.headers.get("Content-Type")?.startsWith("text/html")) throw new Error(`Figures, field ${name}: e-Gov sent no archive (HTTP ${res.status})`);
    await save(res, archive, `figures, field ${name}`);
    await rm(temporary, { recursive: true, force: true });
    // Quoted, so that unzip matches it and not the shell. Exit code 11: no figures in this field.
    const { exitCode } = await Bun.$`unzip -q -o -d ${temporary} ${archive} ${"*/pict/*.*"}`.nothrow().quiet();
    if (exitCode !== 0 && exitCode !== 11) throw new Error(`Figures, field ${name}: unzip failed (${exitCode})`);
    let found = 0;
    const files = exitCode === 11 ? [] : [...new Bun.Glob("*/pict/*").scanSync(temporary)];
    for (const file of files) {
      const path = file.replace("/pict/", "/");
      // The archive also holds texts that are not in force yet
      if (!FIGURE_PATH.test(`figures/${path}`) || !current.has(path.split("/")[0]!)) continue;
      await mkdir(dirname(`${FIGURES}/${path}`), { recursive: true });
      await rename(`${temporary}/${file}`, `${FIGURES}/${path}`);
      found++;
    }
    await Bun.write(done, "");
    count += found;
  }
  await rm(archive, { force: true });
  await rm(temporary, { recursive: true, force: true });
  log("DONE", "scripts::fetch", `${FIGURES}: ${count} figures added`);
}

/** Writes a download to a file and shows how far it is */
async function save(res: Response, path: string, what: string) {
  const total = Number(res.headers.get("Content-Length"));
  const mb = (bytes: number) => Math.floor(bytes / 1e6);
  // The writer does not shorten a file that is already there, such as one left by an interrupted run
  await rm(path, { force: true });
  const out = Bun.file(path).writer();
  let received = 0;
  const writing = (async () => {
    for await (const chunk of res.body!) {
      out.write(chunk);
      await out.flush();
      received += chunk.length;
    }
    await out.end();
  })();
  await spin("scripts::fetch", () => `Downloading ${what}... ${mb(received)}${total ? ` of ${mb(total)}` : ""}MB`, writing);
  if (total && received !== total) throw new Error(`Download was cut short: ${received} / ${total} bytes`);
}

/** The archive has only the text; add what the API would have sent around it */
function likeApiResponse(law: ListedLaw, text: string) {
  const fields = (o: Record<string, unknown>) =>
    Object.entries(o).map(([k, v]) => `<${k}>${Bun.escapeHTML(String(v ?? ""))}</${k}>`).join("");
  return (
    `<law_data_response><law_info>${fields(law.law_info)}</law_info>` +
    `<revision_info>${fields(law.revision_info)}</revision_info>` +
    `<law_full_text>${text.replace(/^\uFEFF?\s*<\?xml[^>]*\?>/, "")}</law_full_text></law_data_response>`
  );
}

async function isFresh(path: string) {
  const file = Bun.file(path);
  return (await file.exists()) && Date.now() - file.lastModified < DAY_MS;
}

function absentOf({ law_info: law, revision_info: revision }: ListedLaw): AbsentLaw | undefined {
  const fate = fateOf(revision);
  const abbrevs = String(revision.abbrev ?? "").split(/[,、，]/).filter(Boolean);
  return fate && { title: revision.law_title, ...(abbrevs.length && { abbrevs }), num: law.law_num, promulgated: String(law.promulgation_date ?? ""), ...fate };
}

async function fetchIndex(): Promise<ListedLaw[]> {
  const laws: ListedLaw[] = [];
  let total = Infinity;
  await spin("scripts::fetch", () => `Fetching the list of laws... ${laws.length}${total < Infinity ? ` of ${total}` : ""}`, (async () => {
    while (laws.length < total) {
      const body = await egov.get(`laws?limit=1000&offset=${laws.length}&response_format=json`, isJson);
      const page: { total_count: number; laws: ListedLaw[] } = JSON.parse(body);
      if (!page.laws.length) throw new Error(`List of laws ended early: ${laws.length}/${page.total_count}`);
      total = page.total_count;
      laws.push(...page.laws);
    }
  })());
  const index: LawEntry[] = laws.map((l) => ({
    id: l.law_info.law_id,
    num: l.law_info.law_num,
    title: l.revision_info.law_title,
    absent: absentOf(l),
  }));
  await Bun.write(INDEX, JSON.stringify(index));
  log("DONE", "scripts::fetch", `${INDEX}: ${index.length} laws`);
  return laws;
}

function isJson(body: string) {
  try {
    JSON.parse(body);
    return true;
  } catch {
    return false;
  }
}
