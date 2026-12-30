// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Where e-Gov has what is not in the converted data. The page asks there itself when it is a static site.
const API = "https://laws.e-gov.go.jp/api/2";

/** figures/<revision>/<file name>. Only these types, so that nothing served from here can run as a page. */
export const FIGURE_PATH = /^figures\/(\w+)\/([\w-]+\.(?:jpe?g|png|gif|pdf))$/i;
const LIST_PATH = /^history\/(\w+)\.json$/;
const VERSION_PATH = /^history\/(\w+)\.xml$/;

export function atEGov(path: string): string | undefined {
  const [, revision, name] = FIGURE_PATH.exec(path) ?? [];
  if (name) return `${API}/attachment/${revision}?src=./pict/${name}`;
  const law = LIST_PATH.exec(path)?.[1];
  if (law) return `${API}/law_revisions/${law}?response_format=json`;
  const version = VERSION_PATH.exec(path)?.[1];
  if (version) return `${API}/law_data/${version}?response_format=xml&law_full_text_format=xml`;
}

/** One version of a law, as e-Gov lists them */
export interface Revision {
  law_revision_id: string;
  amendment_promulgate_date: string | null;
  amendment_enforcement_date: string | null;
  /** Says so when the day is not fixed yet */
  amendment_enforcement_comment: string | null;
  amendment_law_title: string | null;
  amendment_law_num: string | null;
  current_revision_status: "UnEnforced" | "CurrentEnforced" | "PreviousEnforced" | "Repeal" | string;
}
