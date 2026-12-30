// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The SPARQL editor and its results
import { memo, useState } from "react";
import { Cancelled } from "./client.ts";
import { type Cell, MAX_ROWS, type Table } from "./engine.ts";
import { lawIdOf } from "../law/label.ts";
import { SAMPLES } from "./samples.ts";
import { Button } from "./motion.tsx";
import { CopyButton, graph, IriLink, LINE, LINK, Loading, MUTED, SnippetText, useProgress, useSite } from "./ui.tsx";

/** Kept by the page itself, so that the query and its results stay while the reader follows links */
export function useSparql(onRun: (query: string) => void) {
  /** What the user wrote; until then the editor follows the page */
  const [own, setOwn] = useState<string>();
  const [table, setTable] = useState<Table>();
  const [status, setStatus] = useState<{ text: string; isError?: boolean }>({ text: "" });
  const [isRunning, setRunning] = useState(false);
  const run = async (query: string) => {
    if (!query.trim() || isRunning) return;
    onRun(query);
    setRunning(true);
    try {
      const { table, ms } = await graph.ask({ type: "query", query });
      setTable(table);
      const cut = table.total > MAX_ROWS ? `（先頭${MAX_ROWS.toLocaleString()}件を表示）` : "";
      setStatus({ text: `${table.total.toLocaleString()}件${cut}・${ms < 1 ? "1ミリ秒未満" : `${Math.round(ms)}ミリ秒`}` });
    } catch (e) {
      setTable(undefined);
      setStatus(e instanceof Cancelled ? { text: "中止" } : { text: (e as Error).message, isError: true });
    } finally {
      setRunning(false);
    }
  };
  return { own, setOwn, table, status, isRunning, run };
}

export function Sparql({ sparql, suggestion, linkTo }: {
  sparql: ReturnType<typeof useSparql>;
  /** The query to show while the user has not written one */
  suggestion: string;
  linkTo(query: string): string;
}) {
  const { own, setOwn, table, status, isRunning, run } = sparql;
  const query = own ?? suggestion;
  const progress = useProgress(graph);
  return (
    <div className="space-y-3">
      <div role="group" aria-label="サンプルクエリ" id="samples" className="flex flex-wrap gap-2 text-sm">
        {SAMPLES.map((s) => (
          <Button key={s.name} disabled={isRunning} onClick={() => {
            setOwn(s.query.trimEnd());
            void run(s.query.trimEnd());
          }}>{s.name}</Button>
        ))}
      </div>
      <textarea
        id="query" rows={11} value={query} aria-label="SPARQLクエリ" spellCheck={false} autoCapitalize="off" autoComplete="off"
        className="block w-full resize-y rounded-3xl border border-neutral-300 bg-white px-5 py-4 font-mono text-sm leading-relaxed dark:border-neutral-600 dark:bg-neutral-800"
        onChange={(e) => setOwn(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || e.nativeEvent.isComposing) return;
          e.preventDefault();
          void run(query);
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button id="run" look="primary" title="⌘ / Ctrl + Enter" disabled={isRunning} onClick={() => run(query)}>実行</Button>
        <Button disabled={!isRunning} onClick={() => graph.cancel()}>中止</Button>
        <CopyButton text={() => linkTo(query)}>リンクをコピー</CopyButton>
        <output id="status" className={`wrap-anywhere ${!isRunning && status.isError ? "font-semibold" : MUTED}`}>{isRunning ? <Loading>実行中… {progress}</Loading> : status.text}</output>
      </div>
      <section aria-label="検索結果" tabIndex={0} aria-busy={isRunning} className="overflow-auto aria-busy:opacity-50">
        {table && <Results table={table} />}
      </section>
    </div>
  );
}

const Results = memo(function Results({ table: { columns, rows } }: { table: Table }) {
  if (!rows.length) return <p className={MUTED}>該当なし</p>;
  return (
    <table className="w-full border-collapse text-left align-top text-sm">
      <thead><tr>{columns.map((c) => <th key={c} scope="col" className={`border px-3 py-2 ${LINE} ${MUTED}`}>{c}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={`border px-3 py-2 align-top ${LINE}`}>{c && <CellText cell={c} />}</td>)}</tr>)}
      </tbody>
    </table>
  );
});

function CellText({ cell }: { cell: Cell }) {
  const { nameOf } = useSite();
  if (cell.snippet) return <SnippetText snippet={cell.snippet} />;
  if (cell.type !== "iri") return <span className="line-clamp-3 wrap-anywhere">{cell.value}</span>;
  if (lawIdOf(cell.value)) return <IriLink iri={cell.value} className={`inline-block min-w-44 ${LINK}`} />;
  return <span className="font-mono text-xs wrap-anywhere">{nameOf(cell.value)}</span>;
}
