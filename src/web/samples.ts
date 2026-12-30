// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

import chapter from "../../queries/chapter.rq" with { type: "text" };
import citedBy from "../../queries/cited-by.rq" with { type: "text" };
import citedLaws from "../../queries/cited-laws.rq" with { type: "text" };
import delegation from "../../queries/delegation.rq" with { type: "text" };
import describe from "../../queries/describe.rq" with { type: "text" };
import keyword from "../../queries/keyword.rq" with { type: "text" };
import mostCited from "../../queries/most-cited.rq" with { type: "text" };
import { BASE } from "../law/vocab.ts";

export const SAMPLES = [
  { name: "この条を参照する条文", query: citedBy },
  { name: "法律から規則への委任", query: delegation },
  { name: "よく参照される条文", query: mostCited },
  { name: "個情法が参照する法令", query: citedLaws },
  { name: "個情法第4章の条", query: chapter },
  { name: "個情法で「外国」を含む", query: keyword },
  { name: "ある条文の全データ", query: describe },
];

/** The query behind the 参照元 list of a provision */
export const citedByQuery = (iri: string) =>
  citedBy.replace(/<law\/[^>]+>/, () => `<${iri.slice(BASE.length)}>`).trimEnd();
