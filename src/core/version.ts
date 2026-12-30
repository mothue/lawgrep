// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The version and the build number. The number is a hash of the sources: identical sources, same number.
import { join } from "node:path";
import { version } from "../../package.json";

const ROOT = join(import.meta.dir, "../..");

export async function buildNumberOf(root: string): Promise<string> {
  // Scanning gives no fixed order, and the hash must not depend on it
  const files = ["package.json", "bun.lock", ...new Bun.Glob("{src,scripts}/**/*").scanSync(root)].sort();
  const contents = await Promise.all(files.map((f) => Bun.file(join(root, f)).bytes()));
  const hash = new Bun.CryptoHasher("sha256");
  // The path and the length keep the end of a file from looking like the start of the next
  files.forEach((f, i) => hash.update(`${f}\0${contents[i]!.length}\0`).update(contents[i]!));
  return hash.digest("hex").slice(0, 8);
}

export const versionText = async () => `lawgrep v${version} (Build ${await buildNumberOf(ROOT)})`;
