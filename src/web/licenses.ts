// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The licence texts that must go with the site: its own, and that of every package that is really in it
import { readdir } from "node:fs/promises";

const LINE = "=".repeat(80);
/** Public Data License 1.0 asks for the source, and for who changed the data */
const LAWS = `${LINE}\nLaw data (公共データ利用規約 第1.0版)\n${LINE}\n\nNot covered by the AGPL-3.0 of lawgrep.\n\n出典：e-Gov法令検索（デジタル庁） https://laws.e-gov.go.jp/\n公共データ利用規約（第1.0版） https://www.digital.go.jp/resources/open_data/public_data_license_v1.0\ne-Gov法令検索のデータをlawgrepが加工して作成\n`;
/** In the site without being an input of the JavaScript. The style sheet has Tailwind's own styles. */
const ALWAYS = ["tailwindcss", "oxigraph", "@fontsource-variable/noto-sans-jp", "@fontsource-variable/noto-sans"];

/** `inputs` are the files that went into the bundles */
export async function licensesOf(inputs: string[]): Promise<string> {
  const names = new Set([...ALWAYS, ...inputs.flatMap((path) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(path)?.[1] ?? [])]);
  const parts = await Promise.all([...names].sort().map(async (name) => {
    const { version, license } = await Bun.file(`node_modules/${name}/package.json`).json();
    return `${LINE}\n${name} ${version} (${license})\n${LINE}\n\n${(await textOf(name, version)).trim()}\n`;
  }));
  const bencho = await Bun.file("src/web/bencho/LICENSE").text();
  const own = await Bun.file("LICENSE").text();
  return [`${LINE}\nlawgrep (AGPL-3.0-only), Copyright (c) 2026 mothue\n${LINE}\n\n${own.trim()}\n`, LAWS, "lawgrep contains the software and typefaces below.\n", ...parts, `${LINE}\nBencho (MIT)\n${LINE}\n\n${bencho.trim()}\n`].join("\n");
}

async function textOf(name: string, version: string): Promise<string> {
  if (name === "oxigraph") {
    // The package has no licence file, and its WebAssembly contains many Rust crates. The list is made by hand
    // from `cargo tree -p oxigraph-js --target wasm32-unknown-unknown -e normal,no-proc-macro` in its source.
    const file = Bun.file(`src/web/licenses/oxigraph-${version}.txt`);
    if (!(await file.exists())) throw new Error(`${file.name} is missing: collect the licences of the crates in this version of Oxigraph`);
    return file.text();
  }
  const files = (await readdir(`node_modules/${name}`)).filter((f) => /^(licen[sc]e|notice)/i.test(f));
  if (!files.length) throw new Error(`${name} has no licence file: find its licence before publishing it`);
  return (await Promise.all(files.sort().map((f) => Bun.file(`node_modules/${name}/${f}`).text()))).join("\n\n");
}
