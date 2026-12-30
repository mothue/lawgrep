// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Builds the static site, with its data, into dist/
import { build } from "../src/web/build.ts";

await build(true);
