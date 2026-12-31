// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Tables, lists and figures, in the shape the law gives them
import { createContext, type ReactNode, useContext, useState } from "react";
import { type Block, type Cell, isDots, isReading, type Line, type Mark } from "../law/layout.ts";
import { atEGov } from "../law/remote.ts";
import { cacheUrl } from "./remote.ts";
import type { InlineRef } from "./engine.ts";
import { ButtonLink } from "./motion.tsx";
import { segmentsOf, withMarks } from "./statute.ts";
import { LINK, MUTED } from "./ui.tsx";

export interface Showing {
  /** Which text of the law the figures belong to */
  revision: string;
  /** Whether what stands in brackets is pale */
  isDim: boolean;
  hasReadings: boolean;
}
export const ShowingContext = createContext<Showing>({ revision: "", isDim: false, hasReadings: true });

export function RichText({ text, refs = [], marks = [], linkOf }: { text: string; refs?: InlineRef[]; marks?: Mark[]; linkOf?(ref: InlineRef, text: ReactNode): ReactNode }) {
  const { isDim } = useContext(ShowingContext);
  return withMarks(segmentsOf(text, refs), marks).map((s, i) => {
    if (s.blocks) return <span key={i} className={isOneFigure(s.blocks) ? "mx-1 inline-block max-w-full align-middle" : "my-2 block"}><Blocks blocks={s.blocks} /></span>;
    const Tag = s.tag ?? "span";
    const inside = s.marks ? <RichText text={s.text} marks={s.marks} /> : s.ruby ? <Ruby ruby={s.ruby}>{s.text}</Ruby> : s.text;
    return <Tag key={i} className={isDim && s.isAside ? MUTED : undefined}>{s.ref && linkOf ? linkOf(s.ref, inside) : inside}</Tag>;
  });
}

function Ruby({ ruby, children }: { ruby: string; children: string }) {
  const { hasReadings } = useContext(ShowingContext);
  if (isDots(ruby)) return <span className="[text-emphasis:filled_sesame]">{children}</span>;
  // Whatever is no reading belongs to the text, like a second number in a table
  if (!hasReadings && isReading(ruby)) return children;
  // Copied text stays as the law has it
  return <ruby>{children}<rt className="font-normal select-none">{ruby}</rt></ruby>;
}

/** Whether any of these, or what is in their tables, has a reading */
export const hasReading = (of: unknown): boolean =>
  typeof of === "object" && of !== null && (("ruby" in of && isReading(String(of.ruby))) || Object.values(of).some(hasReading));

const isOneFigure = (blocks: Block[]) => blocks.length === 1 && "fig" in blocks[0]!;

export function Blocks({ blocks }: { blocks: Block[] }) {
  return blocks.map((b, i) => ("rows" in b ? <Table key={i} rows={b.rows} /> : "fig" in b ? <Figure key={i} name={b.fig} /> : <LineText key={i} line={b} />));
}

function LineText({ line: { line, marks, title, depth = 0, strong } }: { line: Line }) {
  return (
    <div className={`flex gap-3 ${strong ? "font-semibold" : ""}`} style={{ marginLeft: `${depth * 1.5}em` }}>
      {title && <span className="min-w-[1.5em] shrink-0 font-semibold">{title}</span>}
      <div className="min-w-0 wrap-anywhere"><RichText text={line} marks={marks} /></div>
    </div>
  );
}

const OPEN: Record<string, string> = { t: "border-t-0", b: "border-b-0", l: "border-l-0", r: "border-r-0" };

function Table({ rows }: { rows: Cell[][] }) {
  // A long text in one column would squeeze the others to a few characters
  const isNarrow = rows.every((r) => r.length <= 3);
  return (
    <div className="my-3 overflow-x-auto" tabIndex={0} role="group" aria-label="表">
      <table className="border-collapse text-left text-[calc(0.875rem*var(--statute-scale,1))] leading-relaxed">
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((c, j) => {
                const cell = typeof c === "string" ? { blocks: c ? [{ line: c }] : [] } : c;
                const Tag = cell.head ? "th" : "td";
                const open = [...(cell.open ?? "")].map((side) => OPEN[side]).join(" ");
                return <Tag key={j} colSpan={cell.cols} rowSpan={cell.rows} className={`${isNarrow ? "min-w-28" : "min-w-14"} border border-neutral-300 px-3 py-2 align-top dark:border-neutral-600 ${open}`}><Blocks blocks={cell.blocks} /></Tag>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Figure({ name }: { name: string }) {
  const { revision } = useContext(ShowingContext);
  const [hasFailed, setFailed] = useState(false);
  if (!name) return <span className={`text-sm ${MUTED}`}>（図のデータなし）</span>;
  const path = `figures/${revision}/${name}`;
  const url = cacheUrl(path);
  if (/\.pdf$/i.test(name)) return <span className="my-2 block text-sm"><ButtonLink href={url} target="_blank" rel="noreferrer">PDFを開く</ButtonLink></span>;
  if (hasFailed) return <span className={`text-sm ${MUTED}`}>図の読み込みに失敗 <a className={LINK} href={atEGov(path)} target="_blank" rel="noreferrer">e-Govの図を開く</a></span>;
  // The drawings are black on white, also in the dark
  return <img src={url} alt="図" loading="lazy" className="max-w-full bg-white" onError={() => setFailed(true)} />;
}
