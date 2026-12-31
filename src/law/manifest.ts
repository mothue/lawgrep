// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import type { AbsentLaw } from "./absent.ts";
import type { SearchMeta } from "./search/index.ts";

/** Raised when the page needs files that older data does not have */
export const FORMAT = 2;

/** data/site/manifest.json: what is known of every law without opening it */
export interface Manifest {
  format: number;
  /** When the oldest of the laws was downloaded from e-Gov */
  fetchedAt: string;
  /** Laws whose full text is loaded at the start */
  preload: string[];
  laws: Record<string, { short: string; names: string[]; /** Names it had before */ former?: string[]; num: string; promulgated: string; /** As e-Gov has it: Act, or Act,CabinetOrder when it is both */ type: string; size: number; /** Letters of its text without the 附則 of amending laws. Older data does not have it. */ letters?: number; /** Articles of its main provision, without the deleted ones */ articles?: number }>;
  /** Titles of laws we link to but do not hold */
  cited: Record<string, string>;
  /** Laws that are not in force, which we do not hold either. Older data does not have them. */
  absent?: Record<string, AbsentLaw>;
  search: SearchMeta;
}
