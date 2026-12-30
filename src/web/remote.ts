// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import { atEGov } from "../law/remote.ts";

/** Where the page gets figures and versions: the local server keeps them, a static site has to ask e-Gov each time */
export const cacheUrl = (path: string) => (process.env.REMOTE === "cache" ? `cache/${path}` : (atEGov(path) ?? ""));
