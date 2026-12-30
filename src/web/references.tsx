// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// 参照元 and 参照先: the lists beside an article
import { type ReactNode, useState } from "react";
import type { Citation } from "../law/cited.ts";
import { articleOf, label, labelInArticle, lawIdOf } from "../law/label.ts";
import { BASE } from "../law/vocab.ts";
import { groupByArticle, sortLaws } from "./statute.ts";
import { Button, Chevron, Collapse } from "./motion.tsx";
import { IriLink, LINE, LINK, Loading, MUTED, ROW, SnippetText, useSite } from "./ui.tsx";

/** Laws shown before "show all" */
const FIRST_LAWS = 10;
/** With more citing laws than this, only the closest ones start open */
const OPEN_LAWS = 5;

export function References({ iri, outgoing, incoming, error }: {
  iri: string;
  outgoing: string[];
  /** Not there while the search for them goes on */
  incoming?: Citation[];
  error?: string;
}) {
  return (
    <div data-preview-side="left" data-references className="space-y-8 text-sm">
      <section>
        <Title count={incoming?.length}>参照元</Title>
        {error ? <p className={MUTED}>{error}</p>
          : !incoming ? <p className={MUTED}><Loading>検索中…</Loading></p>
          : !incoming.length ? <p className={MUTED}>なし</p>
          : <LawList key={iri} iri={iri} items={incoming} iriOf={(c) => c.from} detail={(c) => <CitationText key={c.from} citation={c} />} />}
      </section>
      {outgoing.length > 0 && (
        <section>
          <Title count={outgoing.length}>参照先</Title>
          <LawList key={iri} iri={iri} items={outgoing} iriOf={(i) => i}
            detail={(i) => i !== articleOf(i) && <IriLink key={i} iri={i} className={`mr-3 ${LINK}`}>{labelInArticle(i)}</IriLink>} />
        </section>
      )}
    </div>
  );
}

const Title = ({ count, children }: { count?: number; children: ReactNode }) => (
  <h2 className="mb-2 text-base font-semibold">
    {children}
    {count !== undefined && <span className={`ml-2 text-sm font-normal ${MUTED}`}>{count.toLocaleString()}か所</span>}
  </h2>
);

function LawList<T>({ iri, items: all, iriOf, detail }: { iri: string; items: T[]; iriOf(item: T): string; detail(item: T): ReactNode }) {
  const { lawName, namesOf } = useSite();
  const [isAll, setAll] = useState(false);
  const laws = sortLaws(groupByArticle(all, iriOf), lawIdOf(iri)!, namesOf);
  return (
    <>
      {laws.slice(0, isAll ? undefined : FIRST_LAWS).map(({ lawId, articles, closeness }) => (
        <LawGroup key={lawId} name={closeness === 0 ? "この法令" : (lawName(lawId) ?? lawId)} count={articles.filter((a) => a.article !== `${BASE}law/${lawId}` || !a.items.some((i) => iriOf(i) === a.article)).length} isOpenAtFirst={laws.length <= OPEN_LAWS || closeness < 2}>
          <ul className="space-y-3 pt-1 pl-6">
            {articles.map(({ article, items }) => (
              <li key={article}>
                {/* Some laws have no articles; their paragraphs are enough then */}
                {(label(article, () => "").trim() || items.some((i) => iriOf(i) === article)) && (
                  <IriLink iri={article}>{label(article, () => "").trim() || "法令全体"}</IriLink>
                )}
                <div>{items.map(detail)}</div>
              </li>
            ))}
          </ul>
        </LawGroup>
      ))}
      {!isAll && laws.length > FIRST_LAWS && (
        <Button className="mt-2" onClick={() => setAll(true)}>ほか{laws.length - FIRST_LAWS}法令を表示</Button>
      )}
    </>
  );
}

function LawGroup({ name, count, isOpenAtFirst, children }: { name: string; count: number; isOpenAtFirst: boolean; children: ReactNode }) {
  const [isOpen, setOpen] = useState(isOpenAtFirst);
  return (
    <div className={`animate-enter border-t py-2 ${LINE}`}>
      <button type="button" aria-expanded={isOpen} className={`${ROW} flex w-full cursor-pointer py-1 text-left`} onClick={() => setOpen(!isOpen)}>
        <Chevron isOpen={isOpen} className="mt-0.5" />
        <span><span className="font-medium">{name}</span><span className={`ml-2 ${MUTED}`}>{count > 0 && `${count}条`}</span></span>
      </button>
      <Collapse isOpen={isOpen}>{children}</Collapse>
    </div>
  );
}

function CitationText({ citation: { from, snippets } }: { citation: Citation }) {
  const place = labelInArticle(from);
  const link = place && <IriLink iri={from} className={`mr-2 ${LINK}`}>{place}</IriLink>;
  if (!snippets.length) return <p>{link}</p>;
  return snippets.map((s, i) => <SnippetText key={i} snippet={s}>{i === 0 && link}</SnippetText>);
}
