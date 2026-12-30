// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// 詳細検索: which kinds of law to search, and of which years
import { type ReactNode, useId, useRef } from "react";
import type { Filter, Kind } from "../law/search/filter.ts";
import { Collapse } from "./motion.tsx";
import { Check, MUTED } from "./ui.tsx";

const CHOICES: { kind: Kind; name: string }[] = [
  { kind: "constitution", name: "憲法" },
  { kind: "act", name: "法律" },
  { kind: "order", name: "政令" },
  { kind: "edict", name: "勅令" },
  { kind: "ministerial", name: "府省令" },
  { kind: "rule", name: "規則" },
];
const ACTS: { kind: Kind; name: string; note: string }[] = [
  { kind: "act", name: "すべて", note: "すべての法律" },
  { kind: "cabinet", name: "閣法", note: "内閣が提出した法律" },
  { kind: "member", name: "議法", note: "議員が提出した法律（議員立法）" },
];
const isAct = (k: Kind) => ACTS.some((a) => a.kind === k);

export function FilterFields({ filter, onChange }: { filter: Filter; onChange(filter: Filter): void }) {
  const kinds = filter.kinds ?? [];
  const act = kinds.find(isAct);
  const radios = useId();
  /** Keeps its dot while the row closes */
  const lastAct = useRef(act);
  if (act) lastAct.current = act;
  const toggle = (kind: Kind) => {
    const isOn = kind === "act" ? act : kinds.includes(kind);
    onChange({ ...filter, kinds: isOn ? kinds.filter((k) => (kind === "act" ? !isAct(k) : k !== kind)) : [...kinds, kind] });
  };
  return (
    <div className="space-y-3 text-left text-sm">
      <Group title="種別">
        {CHOICES.map(({ kind, name }) => <Check key={kind} isOn={kind === "act" ? Boolean(act) : kinds.includes(kind)} onChange={() => toggle(kind)}>{name}</Check>)}
      </Group>
      <div className="-mt-3"><Collapse isOpen={Boolean(act)}><div className="pt-3">
        <Group title="提出者">
          {ACTS.map(({ kind, name, note }) => <Check key={kind} name={radios} title={note} isOn={(act ?? lastAct.current) === kind} onChange={() => onChange({ ...filter, kinds: [...kinds.filter((k) => !isAct(k)), kind] })}>{name}</Check>)}
        </Group>
      </div></Collapse></div>
      <Group title="公布年">
        <Year label="開始年" value={filter.since} onChange={(since) => onChange({ ...filter, since })} />
        <span>〜</span>
        <Year label="終了年" value={filter.until} onChange={(until) => onChange({ ...filter, until })} />
      </Group>
    </div>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <div role="group" aria-label={title} className="flex items-baseline gap-3">
    <span aria-hidden className={`w-12 shrink-0 ${MUTED}`}>{title}</span>
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">{children}</div>
  </div>
);

const Year = ({ label, value, onChange }: { label: string; value?: number; onChange(year?: number): void }) => (
  <input type="number" placeholder="西暦" inputMode="numeric" min={1868} max={2100} aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.valueAsNumber || undefined)}
    className="w-18 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none rounded-full border border-neutral-300 bg-white px-3.5 py-1 tabular-nums dark:bg-neutral-900 outline-none focus:border-neutral-900 dark:border-neutral-600 dark:focus:border-neutral-400" />
);
