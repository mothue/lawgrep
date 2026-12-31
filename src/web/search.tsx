// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Results of a search by words or by a regular expression
import { useEffect, useMemo, useRef, useState } from "react";
import type { Hit } from "../law/search/doc.ts";
import type { SearchPage as Page } from "../law/search/page.ts";
import { canSort, lettersIn, type Order, type OrderChoice, ORDERS, sortLaws } from "../law/search/order.ts";
import { parseQuery, type Query } from "../law/search/query.ts";
import { BASE } from "../law/vocab.ts";
import { Cancelled } from "./client.ts";
import { dateOf, labelInArticle, lawIdOf, secondsOf } from "../law/label.ts";
import { STATUSES } from "../law/absent.ts";
import { findLaws, formerNameFor, isLawKey, type LawNames, parseDate, splitScope } from "../law/locate.ts";
import { describe, type Filter, isEmpty, lawsWithin } from "../law/search/filter.ts";
import { FilterFields } from "./filter.tsx";
import { Button, Collapse } from "./motion.tsx";
import { FormBadge, IriLink, LINE, LINK, Loading, MUTED, reader, scanner, SELECT, SnippetText, useProgress, useSite, ViewLink } from "./ui.tsx";

const FIRST_LAWS = 5;
const MORE_LAWS = 50;

function parse(words: string, law?: string): { query?: Query; problem?: string } {
  try {
    return { query: parseQuery(words, law) };
  } catch (e) {
    return { problem: (e as Error).message };
  }
}

export function SearchPage({ words, filter, order: asked, usual, lawNames, onShown }: { /** Empty to list the laws that fit the filter */ words: string; filter?: Filter; order?: OrderChoice; /** Where the address names no order */ usual?: Order; lawNames: LawNames[]; onShown(): void }) {
  const { lawName, manifest, open } = useSite();
  const wanted = asked ?? usual;
  const order = wanted && wanted !== "best" && canSort(wanted, manifest.laws) ? wanted : undefined;
  const within = useMemo(() => lawsWithin(filter, manifest.laws), []);
  const scope = useMemo(() => splitScope(words, lawNames), [words, lawNames]);
  const { query, problem } = useMemo((): ReturnType<typeof parse> => (words ? parse(scope.words, scope.law) : {}), [scope]);
  const isRegex = query?.type === "regex";
  const client = isRegex ? scanner : reader;
  const [pages, setPages] = useState<Page[]>([]);
  const [from, setFrom] = useState(0);
  const [error, setError] = useState(problem);
  const [isLoading, setLoading] = useState(Boolean(query));
  const [ms, setMs] = useState(0);
  const isAsking = useRef(false);
  const progress = useProgress(client);
  useEffect(() => {
    if (!query) return onShown();
    let isCurrent = true;
    const start = performance.now();
    isAsking.current = true;
    setLoading(true);
    client.ask({ type: "search", words, filter, order, from })
      .then((page) => isCurrent && setPages((all) => [...all, page]), (e) => isCurrent && setError(e instanceof Cancelled ? "中止" : (e as Error).message))
      .finally(() => {
        if (!isCurrent) return;
        isAsking.current = false;
        setMs(performance.now() - start);
        setLoading(false);
      });
    return () => {
      isCurrent = false;
      // A slow expression must not hold up the next one
      if (isRegex && isAsking.current) scanner.cancel();
    };
  }, [from]);
  useEffect(() => {
    if (pages.length === 1) onShown();
  }, [pages.length]);

  const laws = useMemo(() => {
    if (!words) return sortLaws(within ?? [], order ?? "new", manifest.laws);
    const found = scope.law ? [] : findLaws(words, query, lawNames);
    const fitting = within ? found.filter((id) => within.has(id)) : found;
    // Those not in force have no reading to sort by, and stay at the end
    return order ? [...sortLaws(fitting.filter((id) => manifest.laws[id]), order, manifest.laws), ...fitting.filter((id) => !manifest.laws[id])] : fitting;
  }, [scope]);
  const noteOf = (id: string) => {
    const absent = manifest.absent?.[id];
    if (absent) return STATUSES[absent.status];
    const law = manifest.laws[id];
    if (law?.letters !== undefined && order?.endsWith("Text")) return `${law.letters.toLocaleString()}文字`;
    if (law?.articles !== undefined && order?.endsWith("Articles")) return `${law.articles.toLocaleString()}条`;
    // The order goes by the full name, which the short one does not show
    const full = law && law.short !== law.names[0] ? law.names[0]! : "";
    if (law && order?.endsWith("Name")) {
      const count = `${lettersIn(law.names[0]!)}文字`;
      return full ? `${full}（${count}）` : count;
    }
    if (order === "kana" && full) return full;
    if (!words) return law?.num;
    const former = !isRegex && manifest.laws[id] && formerNameFor(words, manifest.laws[id]);
    return former && `旧法令名：${former}`;
  };
  const date = parseDate(words);
  const isUnknown = isLawKey(words) && !findLaws(words, query, lawNames).length;
  const [lawCount, setLawCount] = useState(words ? FIRST_LAWS : MORE_LAWS);
  const shownLaws = laws.slice(0, lawCount);
  const hits = pages.flatMap((p) => p.hits);
  const last = pages.at(-1);
  const count = hits.length.toLocaleString();
  const total = last?.next === undefined ? `${count}条` : isRegex ? `${count}条以上` : `約${last.candidates.toLocaleString()}条`;
  const status = error ?? (isLoading ? <Loading>検索中… {isRegex && progress}</Loading>
    : hits.length ? `${total}（${order && !isRegex ? ORDERS[order] : "よく参照される順"}）・${secondsOf(ms)}`
    : last?.next !== undefined ? `${order && !isRegex ? "はじめの" : "よく参照される"}${last.next.toLocaleString()}条には該当なし・続きは「さらに表示」（${secondsOf(ms)}）` : `該当なし（${secondsOf(ms)}）`);
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-8">
      <div>
        <h1 className="text-xl font-semibold">{!words ? "法令一覧" : <>{isRegex ? <>正規表現 <code className="font-mono">{scope.words}</code> </> : `「${scope.words}」`}の検索結果</>}</h1>
        {scope.law && (
          <p id="search-scope" className="mt-1 text-sm">
            <span className="mr-3">検索範囲：{lawName(scope.law) ?? scope.law}</span><ViewLink view={{ words: scope.words, filter, order: asked }}>{filter ? "他の法令も検索" : "すべての法令を検索"}</ViewLink>
          </p>
        )}
        {filter && (
          <p id="search-filter" className="mt-1 text-sm">
            <span className="mr-3">絞り込み：{describe(filter)}</span>{words && <ViewLink view={{ words, order: asked }}>絞り込みを解除</ViewLink>}
          </p>
        )}
        <Narrow words={words} filter={filter} order={asked} />
        {!scope.law && !date && (laws.length > 1 || hits.length > 1 || order) && (
          <label className="mt-3 flex items-center gap-3 text-sm">
            <span className={MUTED}>並び順</span>
            <select id="order" className={SELECT} value={order ?? (words ? "best" : "new")} onChange={(e) => {
              const next = e.target.value as OrderChoice;
              open({ words, filter, order: next === (usual ?? "best") ? undefined : next });
            }}>
              {words && <option value="best">おすすめ順</option>}
              {Object.entries(ORDERS).filter(([key]) => canSort(key as Order, manifest.laws)).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
        )}
        {isUnknown && <p id="unknown" className="mt-4 text-sm">この番号の法令は収録なし。廃止された古い法令は<a href="https://hourei.ndl.go.jp/simple" target="_blank" rel="noreferrer" className={LINK}>日本法令索引</a>（国立国会図書館）に収録の可能性あり</p>}
      </div>
      {!words && !laws.length && <p className={MUTED}>該当なし</p>}
      {laws.length > 0 && (
        <section className="animate-enter">
          <h2 className="mb-1 font-semibold">{date ? `${dateOf(date)}公布の法令` : "法令"}{!words && <span className={`ml-2 text-sm font-normal ${MUTED}`}>{laws.length.toLocaleString()}件</span>}</h2>
          <ul id="law-hits" className="space-y-1">{shownLaws.map((id) => <li key={id} className="flex items-baseline gap-2.5"><FormBadge law={id} /><span className="min-w-0"><IriLink iri={`${BASE}law/${id}`} /><span className={`ml-2 text-sm ${MUTED}`}>{noteOf(id)}</span></span></li>)}</ul>
          {shownLaws.length < laws.length && <Button className="mt-2" onClick={() => setLawCount(lawCount + MORE_LAWS)}>さらに表示（残り{(laws.length - lawCount).toLocaleString()}法令）</Button>}
        </section>
      )}
      {words && <section>
        <h2 className="font-semibold">条文</h2>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p id="search-status" role="status" className={`tabular-nums ${MUTED}`}>{status}</p>
          {isLoading && isRegex && <Button onClick={() => scanner.cancel()}>中止</Button>}
        </div>
        <ul id="hits" className="mt-3">{pages.flatMap((p) => p.hits.map((h, i) => <HitItem key={h.article} hit={h} order={i} />))}</ul>
        {last?.next !== undefined && !error && (
          <Button className="mt-4" disabled={isLoading} onClick={() => setFrom(last.next!)}>{isLoading ? <Loading>検索中…</Loading> : "さらに表示"}</Button>
        )}
      </section>}
    </div>
  );
}

/** Changes what the search is narrowed to */
function Narrow({ words, filter, order }: { words: string; filter?: Filter; order?: OrderChoice }) {
  const { open, manifest } = useSite();
  const [draft, setDraft] = useState(filter ?? {});
  const [isOpen, setOpen] = useState(false);
  return (
    <form className="mt-3" onSubmit={(e) => {
      e.preventDefault();
      if (words || !isEmpty(draft)) open({ words, filter: isEmpty(draft) ? undefined : draft, order });
    }}>
      <Button id="detail-toggle" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>詳細検索</Button>
      <div className="-mx-4"><Collapse isOpen={isOpen}>
        <div className="space-y-3 px-4 pt-3 pb-6">
          <FilterFields filter={draft} manifest={manifest} onChange={setDraft} />
          <Button type="submit" look="primary" disabled={!words && isEmpty(draft)}>この条件で検索</Button>
        </div>
      </Collapse></div>
    </form>
  );
}

/** Later results follow a little later, but nobody waits for the last one */
const delayOf = (order: number) => `${Math.min(order, 10) * 20}ms`;

function HitItem({ hit: { article, caption, snippet }, order }: { hit: Hit; order: number }) {
  const place = snippet.source !== article && labelInArticle(snippet.source);
  return (
    <li className={`animate-enter border-t py-3 ${LINE}`} style={{ animationDelay: delayOf(order) }}>
      <FormBadge law={lawIdOf(article) ?? ""} className="mr-2.5" />
      <IriLink iri={article} found={snippet} className={`font-medium ${LINK}`} />
      {caption && <span className={`ml-2 ${MUTED}`}>{caption}</span>}
      <div className="mt-0.5 text-sm">
        <SnippetText snippet={snippet}>{place && <IriLink iri={snippet.source} found={snippet} className={`mr-2 ${LINK}`}>{place}</IriLink>}</SnippetText>
      </div>
    </li>
  );
}
