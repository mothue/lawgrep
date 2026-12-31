// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// 詳細検索: which kinds of law to search, and of which years
import { type ReactNode, useId, useMemo, useRef, useState } from "react";
import type { Manifest } from "../law/manifest.ts";
import { type Filter, hasIssuer, issuersIn, type Kind } from "../law/search/filter.ts";
import { Button, Collapse } from "./motion.tsx";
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
/** Issuers that show at first */
const FIRST_ISSUERS = 12;
const isAct = (k: Kind) => ACTS.some((a) => a.kind === k);

export function FilterFields({ filter, manifest, onChange }: { filter: Filter; manifest?: Manifest; onChange(filter: Filter): void }) {
  const kinds = filter.kinds ?? [];
  const act = kinds.find(isAct);
  const radios = useId();
  /** Keeps its dot while the row closes */
  const lastAct = useRef(act);
  if (act) lastAct.current = act;
  const toggle = (kind: Kind) => {
    const isOn = kind === "act" ? act : kinds.includes(kind);
    const next = isOn ? kinds.filter((k) => (kind === "act" ? !isAct(k) : k !== kind)) : [...kinds, kind];
    // What is out of sight must not narrow the search
    onChange({ ...filter, kinds: next, issuers: next.some(hasIssuer) ? filter.issuers : undefined });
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
      {manifest && <div className="-mt-3"><Collapse isOpen={kinds.some(hasIssuer) || Boolean(filter.issuers?.length)}><div className="pt-3">
        <IssuerFields chosen={filter.issuers ?? []} manifest={manifest} onChange={(issuers) => onChange({ ...filter, issuers })} />
      </div></Collapse></div>}
      <Group title="公布年">
        <Year label="開始年" value={filter.since} onChange={(since) => onChange({ ...filter, since })} />
        <span>〜</span>
        <Year label="終了年" value={filter.until} onChange={(until) => onChange({ ...filter, until })} />
      </Group>
    </div>
  );
}

function IssuerFields({ chosen, manifest, onChange }: { chosen: string[]; manifest: Manifest; onChange(issuers: string[]): void }) {
  const all = useMemo(() => issuersIn(manifest.laws), [manifest]);
  const [isAll, setAll] = useState(false);
  // Those that a badge or the address chose are there from the start, and stay when their mark goes
  const [given] = useState(chosen);
  const shown = isAll ? all : all.filter((name, i) => i < FIRST_ISSUERS || given.includes(name) || chosen.includes(name));
  return (
    <Group title="制定機関">
      {shown.map((name) => <Check key={name} isOn={chosen.includes(name)} onChange={(isOn) => onChange(isOn ? [...chosen, name] : chosen.filter((c) => c !== name))}>{name}</Check>)}
      {all.length > FIRST_ISSUERS && <Button id="all-issuers" aria-expanded={isAll} onClick={() => setAll(!isAll)}>{isAll ? "主な機関だけを表示" : `すべて表示（${all.length}機関）`}</Button>}
    </Group>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <div role="group" aria-label={title} className="flex items-baseline gap-3">
    <span aria-hidden className={`w-14 shrink-0 ${MUTED}`}>{title}</span>
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">{children}</div>
  </div>
);

const Year = ({ label, value, onChange }: { label: string; value?: number; onChange(year?: number): void }) => (
  <input type="number" placeholder="西暦" inputMode="numeric" min={1868} max={2100} aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.valueAsNumber || undefined)}
    className="w-18 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none rounded-full border border-neutral-300 bg-white px-3.5 py-1 tabular-nums dark:bg-neutral-900 outline-none focus:border-neutral-900 dark:border-neutral-600 dark:focus:border-neutral-400" />
);
