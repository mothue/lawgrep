// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import type { Manifest } from "../law/manifest.ts";
import type { Filter } from "../law/search/filter.ts";
import type { Order } from "../law/search/order.ts";
import type { SearchPage } from "../law/search/page.ts";
import type { Citation } from "../law/cited.ts";
import type { Part, Preview, Provision, Table, TocEntry } from "./engine.ts";

export interface Sample {
  lawId: string;
  text: string;
}

export type Request =
  | { type: "ready" }
  | { type: "query"; query: string }
  | { type: "provision"; iri: string }
  | { type: "whole"; iri: string }
  | { type: "toc"; lawId: string }
  | { type: "incoming"; iri: string }
  | { type: "preview"; iri: string }
  | { type: "search"; words: string; filter?: Filter; order?: Order; from: number }
  /** Some words from any article, and its law */
  | { type: "sample" };

export interface Answers {
  ready: Manifest;
  query: { table: Table; ms: number };
  provision: Provision | undefined;
  whole: Part[];
  toc: TocEntry[];
  incoming: Citation[];
  preview: Preview | undefined;
  search: SearchPage;
  sample: Sample | undefined;
}

export type Message =
  | { type: "progress"; text: string }
  | { type: "answer"; id: number; value: unknown }
  | { type: "error"; id: number; message: string };
