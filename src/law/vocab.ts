// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Prefix of every IRI. Do not change it: that would change every published IRI.
export const BASE = "https://mothue.github.io/lawgrep/";
export const NS = `${BASE}ns#`;
/** Escapes only what an IRI cannot hold; Japanese stays readable */
export const encodeIri = (s: string) => s.replace(/[\s<>"{}|\\^`%/?#]/g, encodeURIComponent);
