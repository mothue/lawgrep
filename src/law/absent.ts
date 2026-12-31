// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Laws that e-Gov lists but that are not in force: repealed ones, and those still to come. We have
// no text of them, only what became of them, and of that only what is certain.

export const STATUSES = { Repeal: "廃止", Expire: "失効", LossOfEffectiveness: "実効性喪失", UnEnforced: "施行前" };
export type Status = keyof typeof STATUSES;

export interface Fate {
  status: Status;
  /** Day of the repeal, or of the planned enforcement */
  date?: string;
  /** The law that repealed it */
  by?: { id: string; num: string; title: string };
  /** Its rules still apply to some cases */
  remains?: boolean;
}
export interface AbsentLaw extends Fate {
  title: string;
  abbrevs?: string[];
  num: string;
  promulgated: string;
}

/** `amendment_type` of a version that ends a law */
const REPEALING = "8";

/** From the `revision_info` of the law in the API's list. Undefined for laws in force. */
export function fateOf(revision: Record<string, unknown>): Fate | undefined {
  const get = (name: string) => (typeof revision[name] === "string" ? revision[name] : "");
  const status = get("repeal_status");
  if (status === "None" && get("current_revision_status") === "UnEnforced") return { status: "UnEnforced", date: get("amendment_enforcement_date") || undefined };
  // For these, says the manual of the API, the date is that of some work on the data
  if (status === "Expire" || status === "LossOfEffectiveness") return { status };
  if (status !== "Repeal") return undefined;
  // Rules that outlive their law go on being amended, and then these fields tell of the last amendment:
  // 簡易生命保険法 would be repealed in 2020 by a law about the Civil Code, and not in 2007
  if (revision.remain_in_force === true) return { status, remains: true };
  if (get("amendment_type") !== REPEALING) return { status };
  const date = get("repeal_date");
  const by = { id: get("amendment_law_id"), num: get("amendment_law_num"), title: get("amendment_law_title") };
  return { status, ...(date && date === get("amendment_enforcement_date") && { date }), ...(by.id && by.num && { by }) };
}
