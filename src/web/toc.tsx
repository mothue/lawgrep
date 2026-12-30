// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Table of contents of a law, beside an article or as the page of the law itself
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { TocEntry } from "./engine.ts";
import { ancestorsOf, bare, isAmendingSuppl, type TocNode, tocLabel, treeOf } from "./statute.ts";
import { Chevron, Collapse } from "./motion.tsx";
import { IriLink, LINE, MUTED, ROW } from "./ui.tsx";

const AMENDING = "amending";

export function Toc({ entries, root, current, isAllOpen = false }: {
  entries: TocEntry[];
  /** Show only what is under this chapter */
  root?: string;
  current?: string;
  isAllOpen?: boolean;
}) {
  const nodes = useMemo(() => {
    const find = (list: TocNode[]): TocNode | undefined => {
      for (const n of list) {
        const found = n.iri === root ? n : find(n.children);
        if (found) return found;
      }
    };
    const top = treeOf(entries);
    return (root && find(top)?.children) || top;
  }, [entries, root]);
  const around = useMemo(() => {
    if (!current) return new Set<string>();
    const list = ancestorsOf(entries, current).map((e) => e.iri);
    return new Set([...list, current, ...([...list, current].some(isAmendingSuppl) ? [AMENDING] : [])]);
  }, [entries, current]);

  // Only what the reader opened or closed; everything else follows the current article
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const isOpen = (iri: string) => touched[iri] ?? (around.has(iri) || (isAllOpen && iri !== AMENDING && !isAmendingSuppl(iri)));
  const toggle = (iri: string) => setTouched((t) => ({ ...t, [iri]: !isOpen(iri) }));

  // Bring the current article into view without moving the page
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const reveal = () => {
      const line = list.current?.querySelector<HTMLElement>("[aria-current]");
      const box = line?.closest<HTMLElement>("[data-scroll]");
      if (!line || !box) return;
      const top = line.getBoundingClientRect().top - box.getBoundingClientRect().top;
      if (top < 40 || top > box.clientHeight - 60) box.scrollTop += top - box.clientHeight / 3;
    };
    reveal();
    // Once more when its chapter has finished opening
    const timer = setTimeout(reveal, 320);
    return () => clearTimeout(timer);
  }, [current, entries]);

  const amending = nodes.filter((n) => isAmendingSuppl(n.iri));
  const line = (n: TocNode) => {
    const isCurrent = n.iri === current;
    const name = tocLabel(n);
    return (
      <li key={n.iri}>
        <div className={`flex ${ROW} ${isCurrent ? "bg-neutral-200 font-semibold dark:bg-neutral-700" : ""}`}>
          {n.children.length > 0 ? <Toggle isOpen={isOpen(n.iri)} name={name} onClick={() => toggle(n.iri)} /> : <span className="w-6 shrink-0" />}
          <IriLink iri={n.iri} aria-current={isCurrent ? "location" : undefined} hasPreview={!isCurrent} className="min-w-0 flex-1 py-1 pr-3">
            {isAmendingSuppl(n.iri) ? name.replace(/^附則（(.*)）(?=　抄$|$)/, "$1") : name}
            {n.caption && <span className={`ml-2 font-normal ${MUTED}`}>{bare(n.caption)}</span>}
          </IriLink>
        </div>
        {n.children.length > 0 && <Collapse isOpen={isOpen(n.iri)}><Lines nodes={n.children} line={line} /></Collapse>}
      </li>
    );
  };
  return (
    <ul ref={list} data-preview-side="right" className="leading-snug">
      {nodes.filter((n) => !isAmendingSuppl(n.iri)).map(line)}
      {amending.length > 0 && (
        <li className={`mt-2 border-t pt-2 ${LINE}`}>
          <button type="button" className={`${ROW} flex w-full cursor-pointer text-left`} aria-expanded={isOpen(AMENDING)} onClick={() => toggle(AMENDING)}>
            <Chevron isOpen={isOpen(AMENDING)} className="mt-1.5" />
            <span className="py-1">改正附則 <span className={MUTED}>{amending.length}件</span></span>
          </button>
          <Collapse isOpen={isOpen(AMENDING)}><Lines nodes={amending} line={line} /></Collapse>
        </li>
      )}
    </ul>
  );
}

function Toggle({ isOpen, name, onClick }: { isOpen: boolean; name: string; onClick(): void }) {
  return (
    <button type="button" className="flex cursor-pointer" aria-expanded={isOpen} aria-label={`${name}の中を${isOpen ? "閉じる" : "開く"}`} onClick={onClick}>
      <Chevron isOpen={isOpen} className="mt-1.5" />
    </button>
  );
}

/** Its own component, so that the lines of a closed chapter are never made: some laws have thousands */
const Lines = ({ nodes, line }: { nodes: TocNode[]; line(n: TocNode): ReactNode }) => <ul className="ml-3">{nodes.map(line)}</ul>;
