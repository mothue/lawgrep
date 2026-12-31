// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// The versions of a law, and what each amendment changed
import type { Element } from "@xmldom/xmldom";
import { useEffect, useState } from "react";
import { type Change, compare, type DiffLine, linesOfRow, type Op } from "../law/compare.ts";
import { dateOf, lawIdOf } from "../law/label.ts";
import type { Revision } from "../law/remote.ts";
import { cacheUrl } from "./remote.ts";
import { Chevron, Collapse } from "./motion.tsx";
import { IriLink, LINE, Loading, MUTED, ROW, useSite, ViewLink } from "./ui.tsx";

async function get(path: string) {
  const res = await fetch(cacheUrl(path)).catch(() => undefined);
  if (!res?.ok) throw new Error("改正履歴の取得に失敗（e-Govとの通信エラー）");
  return res;
}
const versionOf = async (revision: string) => {
  const xml = await (await get(`history/${revision}.xml`)).text();
  const root = new DOMParser().parseFromString(xml, "text/xml").documentElement;
  if (root.tagName !== "law_data_response") throw new Error("本文の読み取りに失敗");
  // The same shape as the parser of the conversion, as far as the comparison goes
  return root as unknown as Element;
};

function useLoaded<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key?: string; value?: T; error?: string }>({});
  useEffect(() => {
    let isCurrent = true;
    load().then((value) => isCurrent && setState({ key, value }), (e: Error) => isCurrent && setState({ key, error: e.message }));
    return () => void (isCurrent = false);
  }, [key]);
  return state.key === key ? state : {};
}

const GROUPS = [
  { title: "未施行", has: (r: Revision) => r.current_revision_status === "UnEnforced" },
  { title: "現在の版", has: (r: Revision) => r.current_revision_status === "CurrentEnforced" },
  { title: "過去の版", has: (r: Revision) => !["UnEnforced", "CurrentEnforced"].includes(r.current_revision_status) },
];

export function HistoryPage({ iri, revision, onShown }: { iri: string; revision?: string; onShown(): void }) {
  const { nameOf } = useSite();
  const lawId = lawIdOf(iri) ?? "";
  const law = iri.slice(0, iri.indexOf(lawId) + lawId.length);
  const { value: revisions, error } = useLoaded(async () => ((await (await get(`history/${lawId}.json`)).json()) as { revisions: Revision[] }).revisions, lawId);
  useEffect(() => {
    if (revisions || error) onShown();
  }, [revisions, error, revision]);
  const at = revisions?.findIndex((r) => r.law_revision_id === revision) ?? -1;
  return (
    <div key={revision} className="animate-enter mx-auto max-w-3xl space-y-6 py-8">
      <div className="space-y-2">
        <nav aria-label="この画面の位置" className="flex flex-wrap gap-x-2 text-sm">
          <IriLink iri={law} />
          {revision && <><span aria-hidden className={MUTED}>›</span><ViewLink view={{ show: law, history: "all" }}>改正履歴</ViewLink></>}
        </nav>
        <h1 className="text-2xl font-semibold text-balance">{revisions?.[at] ? whenOf(revisions[at]) : `${nameOf(law)}の改正履歴`}</h1>
      </div>
      {error ? <p role="alert" className="font-semibold">{error}</p>
        : !revisions ? <p role="status" className={MUTED}><Loading>改正履歴を読み込み中…</Loading></p>
        : !revision ? <Versions law={law} revisions={revisions} />
        : at < 0 ? <p className={MUTED}>該当する版なし</p>
        : <Amendment law={law} revision={revisions[at]!} previous={revisions[at + 1]} />}
    </div>
  );
}

function Versions({ law, revisions }: { law: string; revisions: Revision[] }) {
  return (
    <>
      {GROUPS.map(({ title, has }) => {
        const some = revisions.filter(has);
        return some.length > 0 && (
          <section key={title}>
            <h2 className="mb-1 font-semibold">{title} <span className={`text-sm font-normal ${MUTED}`}>{some.length}件</span></h2>
            <ol>{some.map((r) => (
              <li key={r.law_revision_id} className={`border-t ${LINE}`}>
                <ViewLink view={{ show: law, history: r.law_revision_id }} className={`-mx-4 my-1 block px-4 py-2 ${ROW}`}><Summary revision={r} /></ViewLink>
              </li>
            ))}</ol>
          </section>
        );
      })}
    </>
  );
}

const whenOf = ({ amendment_enforcement_date: day, current_revision_status: status }: Revision) =>
  day ? `${dateOf(day)}${status === "UnEnforced" ? "施行予定" : "施行"}` : "施行日未定";

function Summary({ revision }: { revision: Revision }) {
  return (
    <>
      <span className="block font-medium tabular-nums">{whenOf(revision)}</span>
      <AmendingLaw revision={revision} />
    </>
  );
}

function AmendingLaw({ revision: r }: { revision: Revision }) {
  return (
    <>
      {r.current_revision_status === "UnEnforced" && r.amendment_enforcement_comment && <span className={`block text-sm ${MUTED}`}>施行日は未確定：{r.amendment_enforcement_comment}</span>}
      <span className="block text-sm">{r.amendment_law_title ?? "制定"}</span>
      <span className={`block text-sm ${MUTED}`}>{[r.amendment_law_num, r.amendment_promulgate_date && `${dateOf(r.amendment_promulgate_date)}公布`].filter(Boolean).join("・")}</span>
    </>
  );
}

const KIND = { added: "新設", removed: "削除", changed: "変更" };

function Amendment({ law, revision, previous }: { law: string; revision: Revision; previous?: Revision }) {
  const { value: changes, error } = useLoaded(async () => {
    if (!previous) return undefined;
    const [before, after] = await Promise.all([versionOf(previous.law_revision_id), versionOf(revision.law_revision_id)]);
    return compare(before, after);
  }, revision.law_revision_id);
  return (
    <>
      <div className="-mt-4"><AmendingLaw revision={revision} /></div>
      {!previous ? <p className={MUTED}>比較対象なし（e-Gov収録分で最も古い版）</p>
        : error ? <p role="alert" className="font-semibold">{error}</p>
        : !changes ? <p role="status" className={MUTED}><Loading>比較中…</Loading></p>
        : (
          <div>
            {/* What is compared, and the sum of what stands below */}
            <div id="changes" className="flex flex-wrap items-center gap-x-2 gap-y-1 pb-3 text-sm tabular-nums">
              <ViewLink view={{ show: law, history: previous.law_revision_id }}>{whenOf(previous)}</ViewLink>
              <span role="img" aria-label="から" className={MUTED}>→</span>
              <span>{whenOf(revision)}</span>
              {changes.length ? <Counts changes={changes} /> : <span className={`ml-auto ${MUTED}`}>本文の変更なし</span>}
            </div>
            {changes.map((c) => <ChangeItem key={c.iri} change={c} />)}
          </div>
        )}
    </>
  );
}

/** The only colours of the site. The signs and the lines on the words say the same without them. */
const LOOK = {
  "-": {
    text: "−", name: "削除行", line: "bg-red-50 dark:bg-red-950/50", sign: "text-red-700 dark:text-red-400",
    word: "bg-red-200 font-semibold line-through decoration-1 dark:bg-red-900",
  },
  "+": {
    text: "+", name: "追加行", line: "bg-green-50 dark:bg-green-950/50", sign: "text-green-700 dark:text-green-400",
    word: "bg-green-200 font-semibold underline decoration-1 underline-offset-4 dark:bg-green-900",
  },
};
const linesOf = ({ rows }: Change) => rows.map((r) => ("pieces" in r ? linesOfRow(r.pieces) : r));

/** −2 +2, the lines that went and came */
function Counts({ changes }: { changes: Change[] }) {
  const lines = changes.flatMap(linesOf).flat();
  const count = (op: Op) => lines.filter((l) => "op" in l && l.op === op).length;
  return (
    <span className="ml-auto flex gap-2 font-mono text-sm font-semibold tabular-nums">
      {(["-", "+"] as const).map((op) => count(op) > 0 && <span key={op} aria-label={`${LOOK[op].name}${count(op)}`} className={LOOK[op].sign}>{LOOK[op].text}{count(op)}</span>)}
    </span>
  );
}

/** Whole new texts, such as a long 附則, open only when asked */
const LONG = 600;

function ChangeItem({ change }: { change: Change }) {
  const { iri, title, kind, rows } = change;
  const length = rows.reduce((n, r) => n + ("pieces" in r ? r.pieces.reduce((m, p) => m + p.text.length, 0) : 0), 0);
  const [isOpen, setOpen] = useState(kind === "changed" || length < LONG);
  const lines = linesOf(change);
  return (
    <section className={`border-t py-3 ${LINE}`}>
      <h2>
        <button type="button" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)} className={`-mx-3 flex w-[calc(100%+1.5rem)] cursor-pointer items-center gap-2 px-3 py-1 text-left font-semibold ${ROW}`}>
          <Chevron isOpen={isOpen} />{title}<span className={`text-sm font-normal ${MUTED}`}>{KIND[kind]}</span>
          <Counts changes={[change]} />
        </button>
      </h2>
      <Collapse isOpen={isOpen}><div className={`mt-2 overflow-hidden rounded-2xl border font-statute text-[calc(1rem*var(--statute-scale,1))] leading-loose ${LINE}`} data-iri={iri}>{lines.map((l, i) => ("skipped" in l ? <Skipped key={i} count={l.skipped} /> : l.map((line, j) => <LineRow key={`${i}-${j}`} line={line} />)))}</div></Collapse>
    </section>
  );
}

const Skipped = ({ count }: { count: number }) => <p className={`px-4 py-1 text-sm ${MUTED}`}>変更なし {count}行</p>;

function LineRow({ line: { op, pieces } }: { line: DiffLine }) {
  const { text, name, line, sign, word } = LOOK[op];
  const Tag = op === "+" ? "ins" : "del";
  // A line that is new or gone as a whole needs no marks on its words
  const isWhole = pieces.every((p) => p.op !== "=");
  return (
    <Tag className={`flex gap-3 px-4 py-0.5 no-underline ${line}`}>
      <span role="img" aria-label={name} className={`shrink-0 font-mono font-bold select-none ${sign}`}>{text}</span>
      <span className="min-w-0 wrap-anywhere">
        {pieces.map((p, i) => (p.op === "=" || isWhole ? <span key={i}>{p.text}</span> : <span key={i} data-word className={word}>{p.text}</span>))}
      </span>
    </Tag>
  );
}
