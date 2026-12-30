// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Former names of laws. Only the list inside e-Gov's bulk archive has them, not the API.

export const FORMER = "data/former-names.json";
export const FORMER_LIST = "all_law_list.csv";
export type FormerNames = Record<string, string[]>;

export async function readFormerNames(): Promise<FormerNames> {
  const file = Bun.file(FORMER);
  return (await file.exists()) ? file.json() : {};
}

/** Law ID -> its former names, from the list as CSV */
export function formerNamesIn(csv: string): FormerNames {
  const [head, ...rows] = parseCsv(csv.replace(/^\uFEFF/, ""));
  const [id, title, former, planned] = ["法令ID", "法令名", "旧法令名", "未施行"].map((name) => {
    const at = head?.indexOf(name) ?? -1;
    if (at < 0) throw new Error(`${FORMER_LIST} has no column ${name}. Its format may have changed`);
    return at;
  }) as [number, number, number, number];
  const out: FormerNames = {};
  for (const row of rows) {
    // To a version that is not in force yet, the name of today is a former one
    if (!row[former] || row[planned]) continue;
    const names = [...new Set(row[former].split(",").map((n) => n.trim()))].filter((n) => n && n !== row[title]);
    if (names.length) out[row[id]!] = names;
  }
  return out;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  // A field, quoted or not, and what ends it
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    row.push(quoted?.replaceAll('""', '"') ?? plain ?? "");
    if (end === ",") continue;
    if (row.length > 1 || row[0]) rows.push(row);
    row = [];
  }
  return rows;
}
