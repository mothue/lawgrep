// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Reads the converted laws from the disk
import { FORMAT, type Manifest } from "./manifest.ts";

export const DATA = "data/site";

export async function readManifest(): Promise<Manifest> {
  const file = Bun.file(`${DATA}/manifest.json`);
  if (!(await file.exists())) throw new Error("No law data. Run 'bun run fetch --all' and 'bun run convert' first");
  const manifest: Manifest = await file.json();
  if (manifest.format !== FORMAT) throw new Error("The law data was made by another version of lawgrep. Run 'bun run convert'");
  return manifest;
}

export const unzip = async (path: string) => Bun.gunzipSync(await Bun.file(`${DATA}/${path}`).bytes());
export const readJson = async (path: string) => JSON.parse(new TextDecoder().decode(await unzip(path)));
