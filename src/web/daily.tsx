// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Two laws that change every day, below the search box of the first page. Both are off until the reader asks for them.
import { useEffect, useMemo, useState } from "react";
import { dayOf, lawFromDay, lawOfDay } from "../law/daily.ts";
import { dateOf } from "../law/label.ts";
import { BASE } from "../law/vocab.ts";
import type { Preview } from "./engine.ts";
import { Collapse } from "./motion.tsx";
import { useSettings } from "./settings.ts";
import { bare } from "./statute.ts";
import { FormBadge, IriLink, MUTED, reader, useSite } from "./ui.tsx";

/** Zipped size of the laws worth loading for a few lines. One in twenty is larger, and shows its name only. */
const MAX_BYTES = 250_000;

export function DailyLaws() {
  const { manifest } = useSite();
  const { daily, anniversary } = useSettings();
  const day = dayOf(new Date());
  const any = useMemo(() => (daily ? lawOfDay(day, manifest.laws) : undefined), [day, manifest, daily]);
  const born = useMemo(() => (anniversary ? lawFromDay(day, manifest.laws) : undefined), [day, manifest, anniversary]);
  if (!any && !born) return null;
  const [, month, date] = day.split("-").map(Number);
  return (
    <div id="daily" className={`flex w-full flex-wrap gap-4 text-left text-sm ${any && born ? "max-w-3xl" : "max-w-xl"}`}>
      {any && <Card key={any} id={any} title="今日の法律" />}
      {born && <Card key={born} id={born} title={`${month}月${date}日に公布された法令`} />}
    </div>
  );
}

function Card({ id, title }: { id: string; title: string }) {
  const { manifest } = useSite();
  const { names, num, promulgated, size } = manifest.laws[id]!;
  const iri = `${BASE}law/${id}`;
  const [first, setFirst] = useState<Preview>();
  useEffect(() => {
    if (size > MAX_BYTES) return;
    let isCurrent = true;
    // Without it the name is still there
    reader.ask({ type: "preview", iri: `${iri}/art/1` }).then((p) => isCurrent && setFirst(p), () => {});
    return () => void (isCurrent = false);
  }, [iri]);
  return (
    // Beside each other where both have room, below each other on a phone
    <section aria-label={title} className="min-w-0 flex-[1_1_18rem] rounded-3xl border border-neutral-200 bg-white px-5 py-4 dark:border-neutral-700 dark:bg-neutral-900">
      <h2 className={`flex items-center justify-between gap-2 text-xs font-medium ${MUTED}`}>{title}<FormBadge law={id} /></h2>
      <p className="mt-2 text-base leading-snug font-semibold wrap-anywhere"><IriLink iri={iri} title={names[0]} className="line-clamp-3 underline-offset-4 hover:underline">{names[0]}</IriLink></p>
      <p className={`mt-1 text-xs ${MUTED}`}>{num}{promulgated && `・${dateOf(promulgated)}公布`}</p>
      <Collapse isOpen={Boolean(first?.text)}>
        <p className="mt-2 line-clamp-3 leading-relaxed wrap-anywhere">
          <IriLink iri={`${iri}/art/1`} hasPreview={false} className="mr-2 font-medium underline-offset-4 hover:underline">第一条{first?.title && `（${bare(first.title)}）`}</IriLink>
          {first?.text}
        </p>
      </Collapse>
    </section>
  );
}
